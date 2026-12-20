from django.urls import path

from .views import (
    HealthCheckView,
    JobDetailView,
    JobHistoryView,
    JobListCreateView,
    JobPaginatedListView,
)

urlpatterns = [
    path("health/", HealthCheckView.as_view(), name="health-check"),
    path("jobs/", JobListCreateView.as_view(), name="job-list-create"),
    path("jobs/paginated/", JobPaginatedListView.as_view(), name="job-list-paginated"),
    path("jobs/<int:pk>/", JobDetailView.as_view(), name="job-detail"),
    path("jobs/<int:pk>/history/", JobHistoryView.as_view(), name="job-history"),
]
