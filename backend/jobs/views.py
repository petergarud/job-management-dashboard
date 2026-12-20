from django.db import connection, transaction
from django.db.models import OuterRef, QuerySet, Subquery
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Job, JobStatus
from .serializers import (
    JobCreateSerializer,
    JobSerializer,
    JobStatusSerializer,
    JobStatusUpdateSerializer,
)

DEFAULT_PAGE_LIMIT = 50
MAX_PAGE_LIMIT = 100


def get_jobs_with_latest_status() -> QuerySet[Job]:
    latest_status = Subquery(
        JobStatus.objects.filter(job=OuterRef("pk"))
        .order_by("-id")
        .values("status_type")[:1]
    )
    return Job.objects.annotate(current_status=latest_status).order_by("-id")


class HealthCheckView(APIView):
    def get(self, request: Request) -> Response:
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        except Exception:
            return Response(
                {"status": "unavailable"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"status": "ok"}, status=status.HTTP_200_OK)


class JobListCreateView(APIView):
    def get(self, request: Request) -> Response:
        jobs = get_jobs_with_latest_status()
        serializer = JobSerializer(jobs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request: Request) -> Response:
        serializer = JobCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            job = Job.objects.create(name=serializer.validated_data["name"])
            JobStatus.objects.create(
                job=job,
                status_type=JobStatus.StatusType.PENDING,
            )

        job.current_status = JobStatus.StatusType.PENDING
        return Response(JobSerializer(job).data, status=status.HTTP_201_CREATED)


class JobPaginatedListView(APIView):
    def get(self, request: Request) -> Response:
        raw_limit = request.query_params.get("limit")
        if raw_limit is None:
            limit = DEFAULT_PAGE_LIMIT
        else:
            try:
                limit = int(raw_limit)
            except ValueError:
                return Response(
                    {"limit": ["Must be an integer between 1 and 100."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if limit < 1 or limit > MAX_PAGE_LIMIT:
                return Response(
                    {"limit": ["Must be an integer between 1 and 100."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        raw_cursor = request.query_params.get("cursor")
        cursor = None
        if raw_cursor is not None:
            try:
                cursor = int(raw_cursor)
            except ValueError:
                return Response(
                    {"cursor": ["Must be a positive integer."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if cursor < 1:
                return Response(
                    {"cursor": ["Must be a positive integer."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        qs = get_jobs_with_latest_status()
        if cursor is not None:
            qs = qs.filter(id__lt=cursor)

        rows = list(qs[: limit + 1])
        has_more = len(rows) > limit
        page = rows[:limit]
        next_cursor = page[-1].id if has_more else None

        return Response(
            {
                "results": JobSerializer(page, many=True).data,
                "next_cursor": next_cursor,
            },
            status=status.HTTP_200_OK,
        )


class JobDetailView(APIView):
    def patch(self, request: Request, pk: int) -> Response:
        serializer = JobStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_status = serializer.validated_data["status_type"]

        with transaction.atomic():
            job = Job.objects.select_for_update().filter(pk=pk).first()
            if job is None:
                return Response(
                    {"detail": "Not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            JobStatus.objects.create(job=job, status_type=new_status)
            job.save(update_fields=["updated_at"])

        job.current_status = new_status
        return Response(JobSerializer(job).data, status=status.HTTP_200_OK)

    def delete(self, request: Request, pk: int) -> Response:
        job = Job.objects.filter(pk=pk).first()
        if job is None:
            return Response(
                {"detail": "Not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        job.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class JobHistoryView(APIView):
    def get(self, request: Request, pk: int) -> Response:
        if not Job.objects.filter(pk=pk).exists():
            return Response(
                {"detail": "Not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        statuses = JobStatus.objects.filter(job_id=pk).order_by("-id")
        serializer = JobStatusSerializer(statuses, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)
