from pydantic import BaseModel, EmailStr
from app.db.models import RoleEnum


class SignupRequest(BaseModel):
    email: EmailStr
    password: str
    full_name: str
    role: RoleEnum


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
