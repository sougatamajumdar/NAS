from django.http import Http404
from mongoengine.errors import ValidationError as MongoValidationError
from pymongo.errors import AutoReconnect, ServerSelectionTimeoutError
from pymongo.read_preferences import ReadPreference
from rest_framework.exceptions import APIException
from rest_framework.response import Response

from .models import Node, UploadSession


class DatabaseUnavailableException(APIException):
    status_code = 503
    default_detail = "Storage database temporarily unavailable. Please retry in a moment."
    default_code = "service_unavailable"


class NodeMixin:

    def get_node(
        self,
        node_id,
        owner_id=None,
        node_type=None
    ):
        query = {"id": node_id}

        if owner_id:
            query["owner_id"] = owner_id

        if node_type:
            query["type"] = node_type

        try:
            return Node.objects.read_preference(ReadPreference.PRIMARY_PREFERRED).get(**query)

        except Node.DoesNotExist:
            raise Http404("Node not found")
        except MongoValidationError:
            raise Http404("Node not found")
        except (ServerSelectionTimeoutError, AutoReconnect):
            try:
                return Node.objects.read_preference(ReadPreference.SECONDARY_PREFERRED).get(**query)
            except Node.DoesNotExist:
                raise Http404("Node not found")
            except Exception:
                raise DatabaseUnavailableException()

    def check_node_access(
        self,
        node,
        user
    ):
        from .models import Share

        if node.owner_id == user.id:
            return True

        # Check direct share or ancestor folder share
        current = node
        try:
            while current:
                shared = (
                    Share.objects.read_preference(ReadPreference.PRIMARY_PREFERRED)
                    .filter(node=current, shared_with_id=user.id)
                    .first()
                )
                if shared:
                    return True
                current = current.parent
        except (ServerSelectionTimeoutError, AutoReconnect):
            return False

        return False


class UploadSessionMixin:

    def get_upload_session(
        self,
        upload_id,
        user_id
    ):
        try:
            return UploadSession.objects.get(
                upload_id=upload_id,
                owner_id=user_id
            )

        except UploadSession.DoesNotExist:
            raise Http404(
                "Upload session not found"
            )


class ResponseMixin:

    def success(
        self,
        data=None,
        status_code=200
    ):
        return Response(
            data if data is not None else {},
            status=status_code
        )

    def error(
        self,
        message,
        status_code=400
    ):
        return Response(
            {"error": message},
            status=status_code
        )