from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class UserBase(BaseModel):
    """Shared user fields."""

    full_name: str
    email: str
    role: str
    student_id: str | None = None
    is_active: bool = True


class UserRead(UserBase):
    """Public user schema returned from API responses (excludes hashed_password)."""

    id: UUID
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
