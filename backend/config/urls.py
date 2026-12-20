from django.http import JsonResponse
from django.urls import include, path


def json_404(request, exception=None):
    return JsonResponse({"detail": "Not found."}, status=404)


def json_500(request):
    return JsonResponse({"detail": "Internal server error."}, status=500)


handler404 = json_404
handler500 = json_500

urlpatterns = [
    path("api/", include("jobs.urls")),
]
