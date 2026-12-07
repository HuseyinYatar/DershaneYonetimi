from functools import lru_cache
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.auth.keycloak import CurrentUser, KeycloakTokenVerifier
from app.config import get_settings
from app.errors import UnauthorizedError

_bearer = HTTPBearer(auto_error=False)


@lru_cache
def get_token_verifier() -> KeycloakTokenVerifier:
    return KeycloakTokenVerifier(get_settings())


def get_bearer_token(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> str:
    if credentials is None:
        raise UnauthorizedError("TOKEN_MISSING", "A bearer token is required")
    return credentials.credentials


def get_current_user(
    token: Annotated[str, Depends(get_bearer_token)],
    verifier: Annotated[KeycloakTokenVerifier, Depends(get_token_verifier)],
) -> CurrentUser:
    return verifier.verify(token)


# The student's token is passed on to exam-analysis and the user service, which apply their rules.
BearerToken = Annotated[str, Depends(get_bearer_token)]
AnyUser = Annotated[CurrentUser, Depends(get_current_user)]
