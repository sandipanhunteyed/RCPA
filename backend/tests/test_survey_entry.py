from uuid import uuid4

from app.schemas.survey_entry import SurveyEntryCreate


def test_survey_entry_accepts_field_key_value_pairs():
    payload = SurveyEntryCreate(
        product_id=uuid4(),
        template_id=uuid4(),
        values=[
            {"field_key": "retail_name", "value": "Apollo Pharmacy"},
            {"field_key": "mrp_1", "value": 120.50},
        ],
    )
    assert payload.values[0].field_key == "retail_name"
    assert payload.values[1].value == 120.50
