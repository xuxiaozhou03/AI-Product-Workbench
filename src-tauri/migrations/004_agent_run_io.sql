ALTER TABLE agent_runs
  ADD COLUMN input_prompt TEXT NOT NULL DEFAULT '';

ALTER TABLE agent_runs
  ADD COLUMN output_text TEXT;
