from rest_framework import serializers

from .models import Job, JobStatus


class JobSerializer(serializers.ModelSerializer):
    current_status = serializers.CharField(read_only=True)

    class Meta:
        model = Job
        fields = ["id", "name", "current_status", "created_at", "updated_at"]
        read_only_fields = ["id", "current_status", "created_at", "updated_at"]


class JobCreateSerializer(serializers.Serializer):
    name = serializers.CharField(
        max_length=255,
        allow_blank=False,
        trim_whitespace=True,
    )


class JobStatusUpdateSerializer(serializers.Serializer):
    status_type = serializers.ChoiceField(
        choices=JobStatus.StatusType.choices,
        required=True,
    )


class JobStatusSerializer(serializers.ModelSerializer):
    class Meta:
        model = JobStatus
        fields = ["id", "status_type", "timestamp"]
        read_only_fields = ["id", "status_type", "timestamp"]
