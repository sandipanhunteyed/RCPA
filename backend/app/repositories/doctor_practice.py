from app.models.doctor_practice import DoctorPracticeLocation, DoctorPracticeSchedule
from app.repositories.base import Repository

doctor_practice_location_repo = Repository(DoctorPracticeLocation)
doctor_practice_schedule_repo = Repository(DoctorPracticeSchedule)
