from app.models.survey import FieldType, OptionsSource
from app.schemas.survey_template import TemplateFieldCreate


def test_template_field_supports_dynamic_admin_customization():
    field = TemplateFieldCreate(
        field_key="competitor_1",
        label="Competitor 1",
        field_type=FieldType.DROPDOWN,
        required=True,
        options_source=OptionsSource.COMPETITOR_MASTER,
        auto_master_mapping="competitor.1.name",
        sort_order=5,
    )
    assert field.options_source == OptionsSource.COMPETITOR_MASTER
    assert field.auto_master_mapping == "competitor.1.name"
