"""Правила начисления очков для leaderboard.

Все числа собраны здесь, чтобы их можно было менять в одном месте.
"""
from django.utils import timezone

# Базовые очки за сложность задачи
DIFFICULTY_POINTS = {'easy': 10, 'medium': 20, 'hard': 30}

# Множитель за приоритет
PRIORITY_MULTIPLIER = {'low': 1.0, 'medium': 1.25, 'high': 1.5}

# Бонус, если задача выполнена до дедлайна
ON_TIME_BONUS = 5


def calculate_points(difficulty, priority, deadline, completed_at=None):
    """Сколько очков даёт задача, если её выполнить в момент completed_at.

    completed_at=None означает «прямо сейчас».
    """
    completed_at = completed_at or timezone.now()
    base = DIFFICULTY_POINTS.get(difficulty, 0)
    multiplier = PRIORITY_MULTIPLIER.get(priority, 1.0)
    points = round(base * multiplier)
    if deadline is not None and completed_at <= deadline:
        points += ON_TIME_BONUS
    return points
