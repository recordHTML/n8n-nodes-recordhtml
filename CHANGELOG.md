# Changelog

## 0.2.0

- RecordHTML node, Recording → Get: 'Wait for Completion' is now under Options. A workflow that had it turned on needs it set again there.
- RecordHTML node, Recording → Create: Duration goes up to 600 seconds, for accounts allowed to record that long. With 'Max Wait Time' unset, a recording longer than 2.5 minutes is waited for twice its duration plus 5 minutes.

## 0.1.1

The first release on npm (0.1.0 was tagged but never published).

- RecordHTML node: create, get, list, download, delete and estimate recordings, and read the account's credits and limits.
- RecordHTML Trigger node: start a workflow when a recording is ready or did not finish.
