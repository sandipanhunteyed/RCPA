from app.models.survey import SurveyEntry, SurveyTemplate, SurveyTemplateField
from app.repositories.base import Repository

template_repo = Repository(SurveyTemplate)
field_repo = Repository(SurveyTemplateField)
entry_repo = Repository(SurveyEntry)
