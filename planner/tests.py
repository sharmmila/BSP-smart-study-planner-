import json
from datetime import timedelta

from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from .models import Task
from .scoring import ON_TIME_BONUS, calculate_points


def make_task(user, **kw):
    defaults = dict(title='T', deadline=timezone.now() + timedelta(days=1),
                    priority='low', difficulty='easy')
    defaults.update(kw)
    return Task.objects.create(user=user, **defaults)


class ScoringTests(TestCase):
    def test_base_multiplier_and_on_time_bonus(self):
        future = timezone.now() + timedelta(days=1)
        # hard (30) * high (1.5) = 45, + bonus
        self.assertEqual(calculate_points('hard', 'high', future), 45 + ON_TIME_BONUS)
        # easy (10) * low (1.0) = 10, + bonus
        self.assertEqual(calculate_points('easy', 'low', future), 10 + ON_TIME_BONUS)

    def test_no_bonus_when_late(self):
        past = timezone.now() - timedelta(days=1)
        self.assertEqual(calculate_points('medium', 'medium', past), 25)


class TaskApiTests(TestCase):
    def setUp(self):
        self.alice = User.objects.create_user('alice', password='pw-12345-xyz')
        self.bob = User.objects.create_user('bob', password='pw-12345-xyz')
        self.client.login(username='alice', password='pw-12345-xyz')

    def post(self, url, payload):
        return self.client.post(url, json.dumps(payload), content_type='application/json')

    def test_create_task_ok(self):
        deadline = (timezone.now() + timedelta(days=2)).isoformat()
        r = self.post(reverse('create_task_api'), {
            'title': 'Study', 'deadline': deadline, 'priority': 'high', 'difficulty': 'hard'})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(Task.objects.get().user, self.alice)
        self.assertIn('id', r.json()['task'])

    def test_create_task_validation(self):
        r = self.post(reverse('create_task_api'), {'title': '  ', 'deadline': 'nope',
                                                   'priority': 'x', 'difficulty': 'y'})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(set(r.json()['errors']), {'title', 'deadline', 'priority', 'difficulty'})
        self.assertEqual(Task.objects.count(), 0)

    def test_create_task_bad_json_and_method(self):
        r = self.client.post(reverse('create_task_api'), 'not json', content_type='application/json')
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.client.get(reverse('create_task_api')).status_code, 405)

    def test_requires_login(self):
        self.client.logout()
        r = self.post(reverse('create_task_api'), {})
        self.assertEqual(r.status_code, 302)

    def test_complete_and_uncomplete(self):
        t = make_task(self.alice, difficulty='medium', priority='medium')
        url = reverse('complete_task_api', args=[t.id])
        r = self.post(url, {'completed': True})
        t.refresh_from_db()
        self.assertTrue(t.completed)
        self.assertEqual(t.points, 25 + ON_TIME_BONUS)
        self.assertEqual(r.json()['stats']['points_total'], t.points)
        r = self.post(url, {'completed': False})
        t.refresh_from_db()
        self.assertFalse(t.completed)
        self.assertEqual(t.points, 0)

    def test_complete_twice_does_not_double_count(self):
        t = make_task(self.alice)
        url = reverse('complete_task_api', args=[t.id])
        self.post(url, {'completed': True})
        self.post(url, {'completed': True})
        t.refresh_from_db()
        self.assertEqual(t.points, 10 + ON_TIME_BONUS)

    def test_cannot_touch_other_users_tasks(self):
        t = make_task(self.bob)
        self.assertEqual(self.post(reverse('complete_task_api', args=[t.id]), {'completed': True}).status_code, 404)
        self.assertEqual(self.post(reverse('delete_task_api', args=[t.id]), {}).status_code, 404)
        self.assertTrue(Task.objects.filter(pk=t.id).exists())

    def test_delete_task(self):
        t = make_task(self.alice)
        r = self.post(reverse('delete_task_api', args=[t.id]), {})
        self.assertEqual(r.status_code, 200)
        self.assertFalse(Task.objects.filter(pk=t.id).exists())

    def test_complete_rejects_non_bool(self):
        t = make_task(self.alice)
        r = self.post(reverse('complete_task_api', args=[t.id]), {'completed': 'yes'})
        self.assertEqual(r.status_code, 400)


class LeaderboardTests(TestCase):
    def setUp(self):
        self.users = {n: User.objects.create_user(n, password='pw-12345-xyz')
                      for n in ('alice', 'bob', 'carol', 'dave')}
        self.client.login(username='alice', password='pw-12345-xyz')

    def done(self, user, when=None, **kw):
        t = make_task(user, **kw)
        t.mark_complete()
        if when:
            Task.objects.filter(pk=t.pk).update(completed_at=when)
        return t

    def board(self, period='week'):
        return self.client.get(reverse('leaderboard_api'), {'period': period}).json()

    def test_ordering_and_zero_point_users_hidden(self):
        self.done(self.users['alice'], difficulty='easy')                    # 15
        self.done(self.users['bob'], difficulty='hard')                      # 35
        self.done(self.users['bob'], difficulty='easy')                      # +15 = 50
        make_task(self.users['carol'])                                       # not completed
        data = self.board()
        self.assertEqual([e['username'] for e in data['entries']], ['bob', 'alice'])
        self.assertEqual([e['rank'] for e in data['entries']], [1, 2])
        self.assertEqual(data['entries'][0]['completed_count'], 2)
        self.assertTrue(data['entries'][1]['is_me'])
        self.assertEqual(data['me']['rank'], 2)
        self.assertEqual(data['participants'], 2)

    def test_ties_share_rank(self):
        self.done(self.users['alice'])
        self.done(self.users['bob'])
        self.done(self.users['carol'], difficulty='hard')
        ranks = {e['username']: e['rank'] for e in self.board()['entries']}
        self.assertEqual(ranks, {'carol': 1, 'alice': 2, 'bob': 2})

    def test_week_vs_all_time(self):
        old = timezone.now() - timedelta(days=30)
        self.done(self.users['alice'], when=old, difficulty='hard')          # only all-time
        self.done(self.users['bob'])                                         # this week
        week = {e['username'] for e in self.board('week')['entries']}
        allt = {e['username'] for e in self.board('all')['entries']}
        self.assertEqual(week, {'bob'})
        self.assertEqual(allt, {'alice', 'bob'})

    def test_me_without_points(self):
        self.done(self.users['bob'])
        me = self.board()['me']
        self.assertIsNone(me['rank'])
        self.assertEqual(me['points'], 0)

    def test_unknown_period_falls_back_to_week(self):
        self.done(self.users['bob'])
        self.assertEqual(self.board('bogus')['period'], 'week')

    def test_uncompleting_removes_points_from_board(self):
        t = self.done(self.users['bob'])
        t.mark_incomplete()
        self.assertEqual(self.board()['entries'], [])

    def test_does_not_leak_emails(self):
        self.done(self.users['bob'])
        self.assertNotIn('email', json.dumps(self.board()))


class AuthViewTests(TestCase):
    def test_logout_requires_post(self):
        User.objects.create_user('u', password='pw-12345-xyz')
        self.client.login(username='u', password='pw-12345-xyz')
        self.assertEqual(self.client.get(reverse('logout')).status_code, 405)
        self.assertEqual(self.client.post(reverse('logout')).status_code, 302)

    def test_register_validates_password(self):
        r = self.client.post(reverse('register'), {'username': 'new', 'password': '123'})
        self.assertFalse(User.objects.filter(username='new').exists())
        r = self.client.post(reverse('register'), {'username': 'new', 'password': 'long-enough-pw-9'})
        self.assertTrue(User.objects.filter(username='new').exists())

    def test_calendar_page_renders_for_logged_in_user(self):
        u = User.objects.create_user('u', password='pw-12345-xyz')
        make_task(u, title='</script><b>x')
        self.client.login(username='u', password='pw-12345-xyz')
        r = self.client.get(reverse('calendar'))
        self.assertEqual(r.status_code, 200)
