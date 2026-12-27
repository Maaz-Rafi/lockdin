export type BattleSummary={id:string;subject:string;creator?:string;status:string;difficulty:string;question_count:number;timer:number;
  visibility?:string;score?:number|null;won?:boolean|null;created_at:string;
  own?:boolean;creatorSeed?:string;creatorAvatar?:BattleAvatar|null;opponent?:string|null;opponentScore?:number|null};
export type BattleListing={paid:boolean;studentId:string;lobby:BattleSummary[];history:BattleSummary[]};
export type BattleQuestion={question:string;options:string[];correct?:number;explanation?:string};
export type BattleResult=Required<BattleQuestion>&{round:number;choice:number|null;reported:boolean;
  source?:{id:string;title:string;version:string|null;page:number|null;chapter:string}|null};
export type BattleAvatar = {
  avatarKey?: string | null;
  avatarUrl?: string | null;
  avatarStatus?: 'preset' | 'approved' | 'rejected' | null;
};
export type BattleState={id:string;host:string;guest:string|null;subject:string;visibility:'private'|'public';status:string;
  host_ready:boolean;guest_ready:boolean;question_count:number;timer:number;difficulty:string;host_score:number;guest_score:number;
  starts_at:string|null;serverNow:string;round:number|null;deadline:string|null;revealsUntil:string|null;
  question:BattleQuestion|null;choice:number|null;results:BattleResult[]|null;winner:string|null;mine:boolean;opponent:string|null;invite?:string;
  arena_v2?:boolean;chapter?:string|null;hostName?:string;guestName?:string|null;hostAvatar?:BattleAvatar;guestAvatar?:BattleAvatar|null;opponentConnected?:boolean;
  opponentLocked?:boolean;preparing?:boolean;preparation_error?:string|null;roomCode?:string|null;xpEarned?:number;
  joinRequests?:{id:string;name:string}[]};
