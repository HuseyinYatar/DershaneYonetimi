from enum import StrEnum


class Role(StrEnum):
    """Keycloak realm roles (values as they appear in realm_access.roles). Never stored."""

    STUDENT = "student"
    TEACHER = "teacher"
    GUARDIAN = "guardian"
    ADMIN = "admin"
    SUPER_ADMIN = "super-admin"
    # Service accounts of other services, not people.
    INTERNAL_SERVICE = "internal-service"
