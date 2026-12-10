# GoatBot-Pro event এখানে রাখো

GoatBot-Pro-এর `scripts/events/` থেকে `.js` ফাইল কোনো change ছাড়া এখানে
copy করলেই চলবে। Group-এ কেউ join করলে `event.logMessageType` হবে
`"log:subscribe"` (`event.logMessageData.addedParticipants`-এ
`{userFbId, fullName}`), leave করলে `"log:unsubscribe"`।
