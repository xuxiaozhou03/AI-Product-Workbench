ALTER TABLE requirement_units
  ADD COLUMN acceptance_criteria_json TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(acceptance_criteria_json));

ALTER TABLE requirement_units
  ADD COLUMN prototype_mapping_json TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(prototype_mapping_json));
