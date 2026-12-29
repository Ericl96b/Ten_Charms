-- One row per play note. `body` is the note exactly as the phone sent it; `received` is the receiver's own clock, in ms.
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  player TEXT NOT NULL,
  received INTEGER NOT NULL,
  body TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX notes_by_player ON notes (player);
CREATE INDEX notes_by_received ON notes (received);
