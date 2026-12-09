import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(`${process.env.LOCALAPPDATA}\\Microsoft\\Windows\\Notifications\\wpndatabase.db`, { readOnly: true });
const q = db.prepare(`SELECT n.Id, n.Payload, n.ArrivalTime, h.PrimaryId FROM Notification n JOIN NotificationHandler h ON n.HandlerId = h.RecordId WHERE n.Type = 'toast' ORDER BY n.ArrivalTime DESC LIMIT 20`);
q.setReadBigInts(true);
for (const r of q.all()) console.log(r.PrimaryId, r.ArrivalTime, Buffer.from(r.Payload).toString('utf8').slice(0, 300));
