from app.models.master import Competitor, Degree, Doctor, Hospital, Product, Retailer, Speciality, Territory
from app.models.user import Role, User
from app.models.workforce import Designation, Division, Region, Zone
from app.repositories.base import Repository

product_repo = Repository(Product)
retailer_repo = Repository(Retailer)
competitor_repo = Repository(Competitor)
doctor_repo = Repository(Doctor)
hospital_repo = Repository(Hospital)
territory_repo = Repository(Territory)
speciality_repo = Repository(Speciality)
degree_repo = Repository(Degree)
role_repo = Repository(Role)
user_repo = Repository(User)
division_repo = Repository(Division)
designation_repo = Repository(Designation)
zone_repo = Repository(Zone)
region_repo = Repository(Region)
