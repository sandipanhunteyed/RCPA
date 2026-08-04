import { describe, expect, it } from "vitest";
import {
  computeReadOnly,
  computeSectionStatus,
  computeSubmissionRequirements,
  effectiveFields,
  orderedSections,
  roleCanSeeAction,
  shouldAutoStart,
  splitFieldValues,
} from "@/lib/visitTemplateConfig";
import type { RetailerVisitDetail } from "@/types/retailerVisit";
import type { VisitTemplateDetail, VisitTemplateField, VisitTemplateSection } from "@/types/visitTemplate";

function field(overrides: Partial<VisitTemplateField>): VisitTemplateField {
  return {
    id: "field-1",
    section_id: "section-1",
    field_key: "scheme",
    label: "Scheme",
    placeholder: null,
    help_text: null,
    field_type: "text",
    required: false,
    visible: true,
    readonly: false,
    default_value: null,
    sort_order: 1,
    validation_json: null,
    options_source: "static",
    options_json: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

function section(overrides: Partial<VisitTemplateSection>): VisitTemplateSection {
  return {
    id: "section-1",
    visit_template_id: "template-1",
    section_key: "product_observation",
    label: "Product Observation",
    description: null,
    icon: null,
    sort_order: 1,
    is_enabled: true,
    is_collapsible: true,
    fields: [],
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

function template(overrides: Partial<VisitTemplateDetail>): VisitTemplateDetail {
  return {
    id: "template-1",
    company_id: "company-1",
    name: "Default",
    description: null,
    is_default: true,
    is_active: true,
    version: 1,
    gps_required: false,
    checkin_required: false,
    checkout_required: false,
    minimum_accuracy: null,
    allowed_radius: null,
    radius_behavior: "warn",
    manual_override_allowed: true,
    manual_override_reason_required: false,
    draft_enabled: true,
    auto_start_after_checkin: false,
    allow_cancel: true,
    allow_duplicate_visit_same_day: true,
    require_visit_outcome: false,
    require_product: false,
    require_doctor_reference: false,
    require_prescription: false,
    attachments_enabled: false,
    max_files: null,
    allowed_extensions: null,
    maximum_size: null,
    photo_required: false,
    notify_manager_submit: true,
    notify_admin_submit: false,
    notify_mr_approval: false,
    show_product_report: true,
    show_doctor_report: true,
    show_competitor_report: true,
    show_gps_report: true,
    role_visibility: {},
    sections: [],
    active_products: [],
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

function visit(overrides: Partial<RetailerVisitDetail>): RetailerVisitDetail {
  return {
    id: "visit-1",
    company_id: "company-1",
    visit_reference: "RV-202607-00001",
    retailer_id: "retailer-1",
    territory_id: "territory-1",
    beat_id: null,
    mr_user_id: "user-1",
    visit_date: "2026-07-24",
    status: "draft",
    started_at: null,
    completed_at: null,
    contact_person: null,
    visit_purpose: null,
    remarks: null,
    retailer_distance_meters: null,
    retailer_name: null,
    territory_name: null,
    beat_name: null,
    mr_name: null,
    order_id: null,
    order_reference: null,
    order_status: null,
    created_at: "",
    updated_at: "",
    custom_values: {},
    check_in_latitude: null,
    check_in_longitude: null,
    check_in_accuracy_meters: null,
    check_in_at: null,
    check_in_location_source: null,
    check_in_permission_state: null,
    check_in_heading: null,
    check_in_speed: null,
    check_in_altitude: null,
    check_out_latitude: null,
    check_out_longitude: null,
    check_out_accuracy_meters: null,
    check_out_at: null,
    check_out_location_source: null,
    check_out_permission_state: null,
    check_out_heading: null,
    check_out_speed: null,
    check_out_altitude: null,
    location_exception_reason: null,
    products: [],
    competitors: [],
    doctor_references: [],
    prescriptions: [],
    ...overrides,
  };
}

describe("orderedSections", () => {
  it("filters disabled sections and sorts by sort_order", () => {
    const tpl = template({
      sections: [
        section({ id: "a", section_key: "visit_outcome", sort_order: 3 }),
        section({ id: "b", section_key: "visit_context", sort_order: 1, is_enabled: false }),
        section({ id: "c", section_key: "product_observation", sort_order: 2 }),
      ],
    });
    const result = orderedSections(tpl);
    expect(result.map((item) => item.id)).toEqual(["c", "a"]);
  });
});

describe("effectiveFields", () => {
  it("always includes the core identity field even if the template omits it", () => {
    const result = effectiveFields(section({ section_key: "product_observation", fields: [] }));
    const productField = result.find((item) => item.field_key === "product_id");
    expect(productField).toBeDefined();
    expect(productField?.required).toBe(true);
    expect(productField?.visible).toBe(true);
  });

  it("orders configured business fields by sort_order after the core field", () => {
    const result = effectiveFields(
      section({
        section_key: "product_observation",
        fields: [field({ field_key: "scheme", sort_order: 2 }), field({ field_key: "mrp", field_type: "currency", sort_order: 1 })],
      })
    );
    const keys = result.map((item) => item.field_key);
    expect(keys[0]).toBe("product_id");
    expect(keys.slice(1)).toEqual(["mrp", "scheme"]);
  });

  it("hides fields the template marks not visible", () => {
    const result = effectiveFields(section({ section_key: "product_observation", fields: [field({ field_key: "scheme", visible: false })] }));
    expect(result.some((item) => item.field_key === "scheme")).toBe(false);
  });

  it("returns an empty list for an undefined section without crashing", () => {
    expect(effectiveFields(undefined)).toEqual([]);
  });
});

describe("splitFieldValues", () => {
  it("routes known typed keys separately from unknown custom keys", () => {
    const { typed, custom } = splitFieldValues("product_observation", { mrp: 120, scheme: "10+1", loyalty_tier: "gold" });
    expect(typed).toEqual({ mrp: 120, scheme: "10+1" });
    expect(custom).toEqual({ loyalty_tier: "gold" });
  });
});

describe("computeSubmissionRequirements", () => {
  it("requires check-in only when the template configures it", () => {
    const tpl = template({ checkin_required: true });
    const v = visit({ remarks: "outcome noted" });
    const requirements = computeSubmissionRequirements(tpl, v);
    const checkIn = requirements.find((item) => item.key === "checkin");
    expect(checkIn?.met).toBe(false);
  });

  it("marks product requirement met once a product observation exists", () => {
    const tpl = template({ require_product: true });
    const v = visit({ products: [{ id: "p1" } as never] });
    const requirements = computeSubmissionRequirements(tpl, v);
    expect(requirements.find((item) => item.key === "product")?.met).toBe(true);
  });

  it("requires at least one observation or outcome remark", () => {
    const tpl = template({});
    const emptyVisit = visit({});
    expect(computeSubmissionRequirements(tpl, emptyVisit).find((item) => item.key === "content")?.met).toBe(false);
    const withRemarks = visit({ remarks: "Good visit" });
    expect(computeSubmissionRequirements(tpl, withRemarks).find((item) => item.key === "content")?.met).toBe(true);
  });

  it("fails the status requirement once submitted or cancelled", () => {
    const tpl = template({});
    expect(computeSubmissionRequirements(tpl, visit({ status: "submitted" })).find((item) => item.key === "status")?.met).toBe(false);
    expect(computeSubmissionRequirements(tpl, visit({ status: "draft" })).find((item) => item.key === "status")?.met).toBe(true);
  });
});

describe("roleCanSeeAction", () => {
  it("allows any role when no restriction is configured", () => {
    expect(roleCanSeeAction(undefined, "edit", "field_staff")).toBe(true);
    expect(roleCanSeeAction({}, "edit", "field_staff")).toBe(true);
  });

  it("restricts to the configured role list when present", () => {
    expect(roleCanSeeAction({ approve: ["manager", "admin"] }, "approve", "field_staff")).toBe(false);
    expect(roleCanSeeAction({ approve: ["manager", "admin"] }, "approve", "manager")).toBe(true);
  });
});

describe("computeReadOnly", () => {
  it("locks editing once the status is terminal, regardless of ownership", () => {
    expect(computeReadOnly({ statusLocksEdit: true, backendAllowsEdit: true, roleAllowsEdit: true })).toBe(true);
  });

  it("locks editing for a manager without backend edit rights (manager read-only visibility)", () => {
    expect(computeReadOnly({ statusLocksEdit: false, backendAllowsEdit: false, roleAllowsEdit: true })).toBe(true);
  });

  it("locks editing when template role configuration is stricter than backend RBAC", () => {
    expect(computeReadOnly({ statusLocksEdit: false, backendAllowsEdit: true, roleAllowsEdit: false })).toBe(true);
  });

  it("allows editing only when every gate passes", () => {
    expect(computeReadOnly({ statusLocksEdit: false, backendAllowsEdit: true, roleAllowsEdit: true })).toBe(false);
  });
});

describe("computeSectionStatus", () => {
  it("treats visit context as always complete once the visit exists", () => {
    expect(computeSectionStatus(template({}), visit({}), "visit_context")).toBe("complete");
  });

  it("marks an optional, empty section as not_started rather than required", () => {
    const tpl = template({ require_product: false });
    expect(computeSectionStatus(tpl, visit({ products: [] }), "product_observation")).toBe("not_started");
  });

  it("marks a required, empty section as required", () => {
    const tpl = template({ require_doctor_reference: true });
    expect(computeSectionStatus(tpl, visit({ doctor_references: [] }), "doctor_references")).toBe("required");
  });

  it("marks a section complete once it has at least one row, even if the template requires it", () => {
    const tpl = template({ require_prescription: true });
    expect(computeSectionStatus(tpl, visit({ prescriptions: [{ id: "rx-1" } as never] }), "prescription_observation")).toBe("complete");
  });

  it("has no required concept for competitor observation (no template flag exists for it)", () => {
    expect(computeSectionStatus(template({}), visit({ competitors: [] }), "competitor_observation")).toBe("not_started");
    expect(computeSectionStatus(template({}), visit({ competitors: [{ id: "c1" } as never] }), "competitor_observation")).toBe("complete");
  });

  it("treats visit outcome as complete only once remarks are actually filled in", () => {
    const tpl = template({ require_visit_outcome: true });
    expect(computeSectionStatus(tpl, visit({ remarks: null }), "visit_outcome")).toBe("required");
    expect(computeSectionStatus(tpl, visit({ remarks: "  " }), "visit_outcome")).toBe("required");
    expect(computeSectionStatus(tpl, visit({ remarks: "Good visit" }), "visit_outcome")).toBe("complete");
  });

  it("marks an optional, empty section as in_progress once the visit has actively begun (checked in or further)", () => {
    const tpl = template({});
    expect(computeSectionStatus(tpl, visit({ status: "checked_in", competitors: [] }), "competitor_observation")).toBe("in_progress");
    expect(computeSectionStatus(tpl, visit({ status: "in_progress", competitors: [] }), "competitor_observation")).toBe("in_progress");
  });

  it("falls back to not_started for an optional, empty section once the visit has ended (submitted/cancelled)", () => {
    const tpl = template({});
    expect(computeSectionStatus(tpl, visit({ status: "submitted", competitors: [] }), "competitor_observation")).toBe("not_started");
    expect(computeSectionStatus(tpl, visit({ status: "cancelled", competitors: [] }), "competitor_observation")).toBe("not_started");
  });

  it("still reports required over in_progress for an empty, required section on an active visit", () => {
    const tpl = template({ require_product: true });
    expect(computeSectionStatus(tpl, visit({ status: "in_progress", products: [] }), "product_observation")).toBe("required");
  });
});

describe("shouldAutoStart", () => {
  it("auto-starts only when configured and the visit just became checked_in", () => {
    expect(shouldAutoStart(template({ auto_start_after_checkin: true }), "checked_in")).toBe(true);
    expect(shouldAutoStart(template({ auto_start_after_checkin: false }), "checked_in")).toBe(false);
    expect(shouldAutoStart(template({ auto_start_after_checkin: true }), "draft")).toBe(false);
  });
});
