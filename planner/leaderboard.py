"""Логика подсчёта leaderboard (отдельно от views, чтобы её было легко тестировать)."""
from datetime import timedelta

from django.contrib.auth.models import User
from django.db.models import Count, Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

PERIODS = ('week', 'all')
TOP_N = 20


def start_of_week():
    """Понедельник 00:00 текущей недели (в часовом поясе проекта)."""
    today = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
    return today - timedelta(days=today.weekday())


def _ranked_rows(period):
    """Все пользователи с очками > 0, отсортированные, с местами (одинаковые очки = одно место)."""
    done = Q(task__completed=True)
    if period == 'week':
        done &= Q(task__completed_at__gte=start_of_week())

    users = (
        User.objects
        .annotate(
            total_points=Coalesce(Sum('task__points', filter=done), 0),
            done_count=Count('task', filter=done),
        )
        .filter(total_points__gt=0)
        .order_by('-total_points', '-done_count', 'username')
    )

    rows, last_points, last_rank = [], None, 0
    for position, u in enumerate(users, start=1):
        rank = last_rank if u.total_points == last_points else position
        last_points, last_rank = u.total_points, rank
        rows.append({
            'rank': rank,
            'user_id': u.id,
            'username': u.username,
            'points': u.total_points,
            'completed_count': u.done_count,
        })
    return rows


def build_leaderboard(period, current_user):
    """Данные для вкладки Leaderboard."""
    if period not in PERIODS:
        period = 'week'
    rows = _ranked_rows(period)

    entries = [
        {**{k: v for k, v in r.items() if k != 'user_id'}, 'is_me': r['user_id'] == current_user.id}
        for r in rows[:TOP_N]
    ]
    mine = next((r for r in rows if r['user_id'] == current_user.id), None)
    me = {
        'rank': mine['rank'] if mine else None,
        'points': mine['points'] if mine else 0,
        'completed_count': mine['completed_count'] if mine else 0,
        'in_top': any(e['is_me'] for e in entries),
    }
    return {
        'period': period,
        'entries': entries,
        'me': me,
        'participants': len(rows),
    }


def user_stats(user):
    """Короткая сводка для шапки вкладок (очки за неделю / всего, выполнено задач)."""
    tasks = user.task_set.all()
    done = tasks.filter(completed=True)
    week = done.filter(completed_at__gte=start_of_week())
    return {
        'points_total': done.aggregate(s=Coalesce(Sum('points'), 0))['s'],
        'points_week': week.aggregate(s=Coalesce(Sum('points'), 0))['s'],
        'completed': done.count(),
        'total': tasks.count(),
    }
