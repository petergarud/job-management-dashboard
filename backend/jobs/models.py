from django.db import models
from django.utils import timezone


class Job(models.Model):
    name = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-id"]

    def __str__(self) -> str:
        return f"Job({self.id}: {self.name})"


class JobStatus(models.Model):
    class StatusType(models.TextChoices):
        PENDING = "PENDING", "Pending"
        RUNNING = "RUNNING", "Running"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"

    job = models.ForeignKey(
        Job,
        on_delete=models.CASCADE,
        related_name="statuses",
        db_index=False,
    )
    status_type = models.CharField(
        max_length=20,
        choices=StatusType.choices,
    )
    timestamp = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-id"]
        indexes = [
            models.Index(
                fields=["job", "-id"],
                include=["status_type", "timestamp"],
                name="jobstatus_job_id_desc_cov_idx",
            ),
        ]

    def __str__(self) -> str:
        return f"JobStatus({self.id}: job={self.job_id} {self.status_type})"
