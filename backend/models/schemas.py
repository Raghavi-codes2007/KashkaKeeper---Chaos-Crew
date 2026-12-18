"""Request and response schemas for all KakshaKeeper modules."""

from datetime import date, time
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, EmailStr, Field

RoleType = Literal["Student", "Faculty", "Maintenance", "Staff", "Admin"]
RoomStatusType = Literal["Available", "Occupied", "Maintenance"]
BookingStatusType = Literal["Confirmed", "Pending", "Cancelled", "Completed"]
PriorityType = Literal["Low", "Medium", "High", "Critical"]
IssueStatusType = Literal["Open", "In Progress", "Resolved"]
AssignmentStatusType = Literal["Assigned", "In Progress", "Completed", "Reassigned"]


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    role: RoleType = "Student"
    department: str = Field(default="Computer Science", min_length=2, max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    department: Optional[str] = Field(default=None, min_length=2, max_length=120)
    notification_prefs: Optional[Dict[str, Any]] = None


class ClassroomCreate(BaseModel):
    building: str = Field(..., min_length=1, max_length=120)
    floor: int = Field(..., ge=-2, le=50)
    room_number: str = Field(..., min_length=1, max_length=32)
    name: str = Field(..., min_length=2, max_length=160)
    capacity: int = Field(..., gt=0, le=2000)
    amenities: List[str] = Field(default_factory=list)
    status: RoomStatusType = "Available"
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class ClassroomUpdate(BaseModel):
    building: Optional[str] = Field(default=None, min_length=1, max_length=120)
    floor: Optional[int] = Field(default=None, ge=-2, le=50)
    room_number: Optional[str] = Field(default=None, min_length=1, max_length=32)
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    capacity: Optional[int] = Field(default=None, gt=0, le=2000)
    amenities: Optional[List[str]] = None
    status: Optional[RoomStatusType] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class BookingCreate(BaseModel):
    classroom_id: str
    title: str = Field(..., min_length=2, max_length=200)
    booking_date: date
    start_time: time
    end_time: time


class BookingUpdate(BaseModel):
    classroom_id: Optional[str] = None
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    booking_date: Optional[date] = None
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    status: Optional[BookingStatusType] = None


class MaintenanceCreate(BaseModel):
    classroom_id: str
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=5, max_length=4000)
    priority: PriorityType = "Medium"
    image_url: Optional[str] = None


class MaintenanceUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=200)
    description: Optional[str] = Field(default=None, min_length=5, max_length=4000)
    priority: Optional[PriorityType] = None
    status: Optional[IssueStatusType] = None
    assigned_staff_id: Optional[str] = None
    image_url: Optional[str] = None


class StaffAssignRequest(BaseModel):
    issue_id: str
    staff_id: str
    notes: str = Field(default="", max_length=1000)


class StaffAssignmentStatusUpdate(BaseModel):
    status: AssignmentStatusType
    notes: Optional[str] = Field(default=None, max_length=1000)


class MessageCreate(BaseModel):
    receiver_id: str
    body: str = Field(..., min_length=1, max_length=4000)
    thread_id: Optional[str] = None
    booking_id: Optional[str] = None
    issue_id: Optional[str] = None


class AIChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    active_page: str = Field(default="dashboard", max_length=64)
    history: List[Dict[str, str]] = Field(default_factory=list)


class AIVoiceRequest(BaseModel):
    transcript: str = Field(..., min_length=1, max_length=2000)
    active_page: str = Field(default="dashboard", max_length=64)
