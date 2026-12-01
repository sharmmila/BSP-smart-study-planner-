from django.db import models
from django.contrib.auth.models import User
from django.utils import timezone

from .scoring import calculate_points


class Task(models.Model):
    PRIORITY_CHOICES = [
        ('low', 'Low'),
        ('medium', 'Medium'),
        ('high', 'High'),
    ]

    DIFFICULTY_CHOICES = [
        ('easy', 'Easy'),
        ('medium', 'Medium'),
        ('hard', 'Hard'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, null=True, blank=True)
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    start = models.DateTimeField(null=True, blank=True)   # время начала (необязательно)
    deadline = models.DateTimeField()                      # время окончания / дедлайн
    priority = models.CharField(max_length=10, choices=PRIORITY_CHOICES)
    difficulty = models.CharField(max_length=10, choices=DIFFICULTY_CHOICES)
    created_at = models.DateTimeField(auto_now_add=True)

    # --- leaderboard ---
    completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)
    points = models.PositiveIntegerField(default=0)        # очки, уже полученные за задачу

    def __str__(self):
        return self.title

    def potential_points(self):
        """Очки, которые задача принесёт, если выполнить её сейчас."""
        return calculate_points(self.difficulty, self.priority, self.deadline)

    def mark_complete(self):
        if self.completed:
            return
        now = timezone.now()
        self.completed = True
        self.completed_at = now
        self.points = calculate_points(self.difficulty, self.priority, self.deadline, now)
        self.save(update_fields=['completed', 'completed_at', 'points'])

    def mark_incomplete(self):
        if not self.completed:
            return
        self.completed = False
        self.completed_at = None
        self.points = 0
        self.save(update_fields=['completed', 'completed_at', 'points'])
