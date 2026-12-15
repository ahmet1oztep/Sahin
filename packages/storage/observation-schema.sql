CREATE TABLE receipt_observations(id TEXT PRIMARY KEY,line_id TEXT NOT NULL REFERENCES receipt_lines(id),
 seq INTEGER NOT NULL CHECK(seq>0),receipt_version INTEGER NOT NULL,line_version INTEGER NOT NULL,
 observed_json TEXT NOT NULL CHECK(json_valid(observed_json)),findings_json TEXT NOT NULL CHECK(json_valid(findings_json)),
 outcome TEXT NOT NULL CHECK(outcome IN('blocked','awaiting_approval','ready')),actor_id TEXT NOT NULL REFERENCES staff(id),at_utc TEXT NOT NULL,
 content_hash TEXT NOT NULL,UNIQUE(line_id,seq));
CREATE TRIGGER observation_no_update BEFORE UPDATE ON receipt_observations BEGIN SELECT RAISE(ABORT,'immutable observation'); END;
CREATE TRIGGER observation_no_delete BEFORE DELETE ON receipt_observations BEGIN SELECT RAISE(ABORT,'immutable observation'); END;
CREATE TRIGGER approval_observation_scope BEFORE INSERT ON receipt_approvals WHEN NEW.observation_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM receipt_observations o WHERE o.id=NEW.observation_id AND o.line_id=NEW.line_id AND o.receipt_version=NEW.receipt_version AND o.line_version=NEW.line_version AND o.outcome='awaiting_approval' AND o.seq=(SELECT MAX(seq) FROM receipt_observations WHERE line_id=o.line_id)) BEGIN SELECT RAISE(ABORT,'stale observation'); END;

CREATE TABLE incident_observations(incident_id TEXT NOT NULL REFERENCES incidents(id),observation_id TEXT NOT NULL REFERENCES receipt_observations(id),PRIMARY KEY(incident_id,observation_id));
CREATE TRIGGER incident_observation_no_update BEFORE UPDATE ON incident_observations BEGIN SELECT RAISE(ABORT,'immutable link'); END;
CREATE TRIGGER incident_observation_no_delete BEFORE DELETE ON incident_observations BEGIN SELECT RAISE(ABORT,'immutable link'); END;
