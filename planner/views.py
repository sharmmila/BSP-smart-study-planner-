import json

from django.contrib import messages
from django.contrib.auth import login, logout
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils.dateparse import parse_datetime
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST

from .leaderboard import build_leaderboard, user_stats
from .models import Task


# ---------------------------------------------------------------- pages

def startup_view(request):
    return render(request, 'planner/startup.html')


def register_view(request):
    if request.method != 'POST':
        return redirect('login')

    username = (request.POST.get('username') or '').strip()
    password = request.POST.get('password') or ''
    email = (request.POST.get('email') or '').strip()
    first_name = (request.POST.get('first_name') or '').strip()
    last_name = (request.POST.get('last_name') or '').strip()

    if not username or not password:
        messages.error(request, 'Username and password are required.')
        return redirect('login')

    if User.objects.filter(username__iexact=username).exists():
        messages.error(request, 'Username already taken.')
        return redirect('login')

    try:
        validate_password(password)
    except ValidationError as exc:
        messages.error(request, ' '.join(exc.messages))
        return redirect('login')

    user = User.objects.create_user(
        username=username, password=password,
        email=email, first_name=first_name, last_name=last_name,
    )
    login(request, user)
    return redirect('calendar')


@require_POST
def logout_view(request):
    logout(request)
    return redirect('login')


def serialize_task(task):
    """Задача -> dict для JSON. Время отдаём в ISO (UTC), браузер сам переводит в локальное."""
    return {
        'id': task.id,
        'title': task.title,
        'description': task.description,
        'start': task.start.isoformat() if task.start else None,
        'deadline': task.deadline.isoformat(),
        'priority': task.priority,
        'difficulty': task.difficulty,
        'completed': task.completed,
        'points': task.points,
        'potential_points': task.potential_points(),
    }


@login_required
@ensure_csrf_cookie
def calendar_view(request):
    tasks = Task.objects.filter(user=request.user).order_by('deadline')
    return render(request, 'planner/calendar.html', {
        'tasks_data': [serialize_task(t) for t in tasks],
        'stats': user_stats(request.user),
    })


# ---------------------------------------------------------------- JSON API

def _json_body(request):
    try:
        data = json.loads(request.body or b'{}')
    except (ValueError, UnicodeDecodeError):
        return None
    return data if isinstance(data, dict) else None


def _parse_aware(value):
    """'2026-12-01T14:30:00Z' -> aware datetime. Возвращает None, если формат неверный."""
    if not isinstance(value, str):
        return None
    dt = parse_datetime(value)
    if dt is None:
        return None
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt)
    return dt


@login_required
@require_POST
def create_task_api(request):
    data = _json_body(request)
    if data is None:
        return JsonResponse({'error': 'Invalid JSON.'}, status=400)

    errors = {}
    title = (data.get('title') or '').strip() if isinstance(data.get('title'), str) else ''
    if not title:
        errors['title'] = 'Title is required.'
    elif len(title) > 255:
        errors['title'] = 'Title is too long (max 255 characters).'

    priority = data.get('priority', 'low')
    if priority not in dict(Task.PRIORITY_CHOICES):
        errors['priority'] = 'Invalid priority.'

    difficulty = data.get('difficulty', 'easy')
    if difficulty not in dict(Task.DIFFICULTY_CHOICES):
        errors['difficulty'] = 'Invalid difficulty.'

    deadline = _parse_aware(data.get('deadline'))
    if deadline is None:
        errors['deadline'] = 'A valid deadline is required.'

    start = None
    if data.get('start'):
        start = _parse_aware(data.get('start'))
        if start is None:
            errors['start'] = 'Invalid start time.'

    description = data.get('description', '')
    if not isinstance(description, str):
        errors['description'] = 'Invalid description.'

    if errors:
        return JsonResponse({'errors': errors}, status=400)

    task = Task.objects.create(
        user=request.user, title=title, description=description.strip(),
        start=start, deadline=deadline, priority=priority, difficulty=difficulty,
    )
    return JsonResponse({'status': 'ok', 'task': serialize_task(task),
                         'stats': user_stats(request.user)}, status=201)


@login_required
@require_POST
def delete_task_api(request, task_id):
    task = get_object_or_404(Task, pk=task_id, user=request.user)
    task.delete()
    return JsonResponse({'status': 'ok', 'stats': user_stats(request.user)})


@login_required
@require_POST
def complete_task_api(request, task_id):
    """Отметить задачу выполненной / снять отметку. Тело: {"completed": true|false}."""
    task = get_object_or_404(Task, pk=task_id, user=request.user)
    data = _json_body(request)
    if data is None or not isinstance(data.get('completed'), bool):
        return JsonResponse({'error': '"completed" must be true or false.'}, status=400)

    if data['completed']:
        task.mark_complete()
    else:
        task.mark_incomplete()
    return JsonResponse({'status': 'ok', 'task': serialize_task(task),
                         'stats': user_stats(request.user)})


@login_required
@require_GET
def leaderboard_api(request):
    period = request.GET.get('period', 'week')
    return JsonResponse(build_leaderboard(period, request.user))
