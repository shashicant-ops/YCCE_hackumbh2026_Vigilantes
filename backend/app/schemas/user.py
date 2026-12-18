from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr

from app.db.models import RoleEnum


class UserRead(BaseModel):
    id: UUID
    email: EmailStr
    full_name: str
    role: RoleEnum
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StudentProfileRead(BaseModel):
    id: UUID
    user_id: UUID
    roll_number: str
    branch: str
    year: int
    mentor_id: Optional[UUID] = None

    model_config = ConfigDict(from_attributes=True)


class MentorProfileRead(BaseModel):
    id: UUID
    user_id: UUID
    department: str
    max_mentee_load: int

    model_config = ConfigDict(from_attributes=True)
