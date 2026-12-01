from django.contrib import admin
from .models import Task


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ('title', 'user', 'deadline', 'priority', 'difficulty', 'completed', 'points')
    list_filter = ('completed', 'priority', 'difficulty')
    search_fields = ('title', 'user__username')
