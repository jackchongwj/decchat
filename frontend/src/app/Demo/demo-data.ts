// Seed data for the in-browser demo backend (environment.demo === true).
// Everything here is fictional sample data.

export interface DemoUser {
  UserId: number;
  UserName: string;
  ProfileName: string;
  Password: string;
  ProfilePicture: string;
  IsDeleted: boolean;
  IsOnline: boolean;
}

export interface DemoRoom {
  ChatRoomId: number;
  RoomName: string;
  RoomProfilePic: string;
  RoomType: boolean;      // false = private chat, true = group
  InitiatedBy: number;
}

export interface DemoMember {
  UserChatRoomId: number;
  ChatRoomId: number;
  UserId: number;
  IsDeleted: boolean;
}

export interface DemoMessage {
  MessageId: number;
  Content: string;
  UserChatRoomId: number;
  TimeStamp: string;
  ResourceUrl: string;
  IsDeleted: boolean;
}

export interface DemoFriend {
  RequestId: number;
  SenderId: number;
  ReceiverId: number;
  Status: number;         // 1 = pending, 2 = accepted, 3 = rejected
}

export interface DemoDb {
  version: number;
  users: DemoUser[];
  rooms: DemoRoom[];
  members: DemoMember[];
  messages: DemoMessage[];
  friends: DemoFriend[];
  sessions: Record<string, number>;   // refresh token -> userId
}

export const DEMO_DB_VERSION = 1;
export const DEMO_USERNAME = 'demo';
export const DEMO_PASSWORD = 'demo1234';

/** Initials avatar as an inline SVG data URI, so the demo needs no image hosting. */
export function avatar(name: string, color: string): string {
  const initials = name.replace(/[^\p{L}\p{N}\s]/gu, '').trim().split(/\s+/)
    .map(p => p[0]).join('').slice(0, 2).toUpperCase() || '?';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">`
    + `<rect width="96" height="96" fill="${color}"/>`
    + `<text x="48" y="48" dy=".35em" text-anchor="middle" font-family="Segoe UI,Helvetica,Arial,sans-serif" `
    + `font-size="38" font-weight="600" fill="#ffffff">${initials}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

const PALETTE = ['#1677ff', '#f5222d', '#722ed1', '#13c2c2', '#fa8c16', '#eb2f96', '#52c41a', '#2f54eb', '#faad14', '#389e0d'];
export function colorFor(id: number): string {
  return PALETTE[(id - 1) % PALETTE.length];
}

export function createSeed(): DemoDb {
  const now = Date.now();
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

  const people: Array<[string, string, boolean]> = [
    ['demo', 'Demo User', true],
    ['aiden', 'Aiden Tan', true],
    ['meiling', 'Mei Ling', false],
    ['priya', 'Priya Nair', true],
    ['hafiz', 'Hafiz Rahman', false],
    ['sofia', 'Sofia Lim', true],
    ['kenji', 'Kenji Ito', false],
    ['daniel', 'Daniel Wong', true],
    ['aisyah', 'Nur Aisyah', false],
    ['marcus', 'Marcus Lee', true],
  ];
  const users: DemoUser[] = people.map(([UserName, ProfileName, IsOnline], i) => ({
    UserId: i + 1, UserName, ProfileName, Password: DEMO_PASSWORD,
    ProfilePicture: avatar(ProfileName, colorFor(i + 1)), IsDeleted: false, IsOnline,
  }));

  const db: DemoDb = { version: DEMO_DB_VERSION, users, rooms: [], members: [], messages: [], friends: [], sessions: {} };

  const addRoom = (name: string, isGroup: boolean, initiator: number, memberIds: number[]) => {
    const room: DemoRoom = {
      ChatRoomId: db.rooms.length + 1, RoomName: name, RoomType: isGroup, InitiatedBy: initiator,
      RoomProfilePic: isGroup ? avatar(name, colorFor(db.rooms.length + 3)) : '',
    };
    db.rooms.push(room);
    for (const UserId of memberIds) {
      db.members.push({ UserChatRoomId: db.members.length + 1, ChatRoomId: room.ChatRoomId, UserId, IsDeleted: false });
    }
    return room.ChatRoomId;
  };

  // Messages are pushed in chronological order so MessageId grows with time, like the real DB.
  const pending: Array<{ room: number; user: number; text: string; minutesAgo: number; url?: string }> = [];
  const say = (room: number, user: number, text: string, minutesAgo: number, url = '') =>
    pending.push({ room, user, text, minutesAgo, url });

  // Friends of the demo user (accepted) + their private chats
  const friendIds = [2, 3, 4, 5];
  for (const id of friendIds) {
    db.friends.push({ RequestId: db.friends.length + 1, SenderId: id, ReceiverId: 1, Status: 2 });
  }
  const withAiden = addRoom('', false, 2, [1, 2]);
  const withMei = addRoom('', false, 3, [1, 3]);
  const withPriya = addRoom('', false, 4, [1, 4]);
  const withHafiz = addRoom('', false, 5, [1, 5]);

  // Pending friend request to the demo user
  db.friends.push({ RequestId: db.friends.length + 1, SenderId: 7, ReceiverId: 1, Status: 1 });

  const hiking = addRoom('Weekend Hiking', true, 1, [1, 2, 3, 6]);
  const phoenix = addRoom('Project Phoenix', true, 4, [1, 2, 4, 5]);

  say(withAiden, 2, 'Hey! Are we still on for badminton Thursday?', 60 * 26);
  say(withAiden, 1, 'Yes! 8pm at the usual court?', 60 * 26 - 5);
  say(withAiden, 2, "Perfect. I'll book two courts, Hafiz might join", 60 * 26 - 8);
  say(withAiden, 1, 'Nice, bring the spare racket 🏸', 60 * 26 - 10);
  say(withAiden, 2, 'Btw the token refresh flow feels so much smoother now', 45);
  say(withAiden, 2, 'No more random logouts 🙌', 44);

  say(withMei, 3, 'Morning! Could you review my PR when you have a sec?', 60 * 5);
  say(withMei, 1, 'Sure, which one?', 60 * 5 - 3);
  say(withMei, 3, 'The one for message search pagination', 60 * 5 - 4);
  say(withMei, 1, 'Looks good, left two small comments', 60 * 4);
  say(withMei, 3, 'Thanks, fixed both 🙏', 60 * 3);

  say(withPriya, 4, 'Lunch at 12:30? 🍜', 60 * 2);
  say(withPriya, 1, 'Sounds good, the ramen place?', 60 * 2 - 2);
  say(withPriya, 4, 'Yes!', 60 * 2 - 3);

  say(withHafiz, 5, 'Can you send me the API docs link again?', 60 * 24 * 2);
  say(withHafiz, 1, "Swagger is at /swagger when you run the backend locally", 60 * 24 * 2 - 5);
  say(withHafiz, 5, 'Got it, thanks!', 60 * 24 * 2 - 6);

  say(hiking, 1, "Who's in for a hike this Saturday?", 60 * 30);
  say(hiking, 6, 'Me! What time?', 60 * 30 - 4);
  say(hiking, 2, 'Count me in', 60 * 30 - 6);
  say(hiking, 1, 'Meet 6:30am at the trail entrance, bring water', 60 * 30 - 9);
  say(hiking, 3, "I'll bring snacks 🍌", 60 * 29);
  say(hiking, 6, 'Weather looks clear 🌤', 90);

  // A longer group history (> 30 messages) so scroll-up pagination can be tried.
  const lines = [
    'Morning team ☀️ standup in 5',
    'Pushed the SignalR typing indicator',
    "Nice, I'll test it after lunch",
    'Rate limiting is live on staging, 50 requests/min per IP',
    'Does token renewal still work after the CORS change?',
    'Yes, the interceptor retries the request after renewing',
    'Can someone review the group member removal PR?',
    'On it',
    'Merged ✅',
    'Azure pipeline is green again',
    'Who broke the build? 😅',
    'My bad, fixed now',
    'Redis cache hit rate looks good',
    "Let's demo on Friday",
    "I'll prepare the slides",
    'Remember to update the stored procedure scripts',
    'Done, added RetrieveMessageByPagination',
    'Message search works across the whole history now 🔍',
    'Error logs in Mongo are much cleaner now',
    'Great work everyone 🙌',
    'Image upload size limit is 7MB, documented in the README',
    'Should group admins be able to rename groups?',
    'Yes, already supported',
  ];
  const senders = [4, 2, 5, 1, 4, 5, 2];
  const total = 42;
  for (let i = 0; i < total; i++) {
    say(phoenix, senders[i % senders.length], lines[i % lines.length], 60 * 72 - i * 95);
  }
  say(phoenix, 4, 'Final logo for the app 🎉', 120, 'assets/loginpage.jpg');
  say(phoenix, 2, 'Love it!', 115);
  say(phoenix, 5, 'Ship it 🚀', 110);

  pending.sort((a, b) => b.minutesAgo - a.minutesAgo);
  for (const m of pending) {
    const member = db.members.find(x => x.ChatRoomId === m.room && x.UserId === m.user)!;
    db.messages.push({
      MessageId: db.messages.length + 1, Content: m.text, UserChatRoomId: member.UserChatRoomId,
      TimeStamp: ago(m.minutesAgo), ResourceUrl: m.url ?? '', IsDeleted: false,
    });
  }
  return db;
}
