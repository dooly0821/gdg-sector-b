// Sliding expiration: only time since the last successful write counts.
export const ROOM_TTL=7200,IDLE_ROOM_TTL=300;
export function roomRetentionSeconds(room){
 if(room?.phase==='closed')return 0;
 if(['lobby','loading','playing','failed','complete','sector-x'].includes(room?.phase))return IDLE_ROOM_TTL;
 return ROOM_TTL;
}
// Zero retention is a deletion, never SET EX 0. All deletes are guarded by
// the same lease or exact-state CAS as the existing room writes.
export const roomCommitScript="if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end; if tonumber(ARGV[3])==0 then redis.call('DEL',KEYS[2],KEYS[3]) else redis.call('SET',KEYS[2],ARGV[2],'EX',ARGV[3]) end; redis.call('DEL',KEYS[1]); return 1";
export const roomSyncCasScript="local current=redis.call('GET',KEYS[2]); if not current then return {3} end; if redis.call('EXISTS',KEYS[1])==1 then return {0,current} end; if current~=ARGV[1] then return {2,current} end; if tonumber(ARGV[3])==0 then redis.call('DEL',KEYS[2],KEYS[3]) else redis.call('SET',KEYS[2],ARGV[2],'EX',ARGV[3]) end; return {1}";
export const bossCommitScript="local v=redis.call('GET',KEYS[1]); if not v or v~=ARGV[1] then return 0 end; if tonumber(ARGV[3])==0 then redis.call('DEL',KEYS[1]) else redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]) end; return 1";
export const bossSyncCasScript="local v=redis.call('GET',KEYS[1]); if not v then return {3} end; if v~=ARGV[1] then return {2,v} end; if tonumber(ARGV[3])==0 then redis.call('DEL',KEYS[1]) else redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]) end; return {1}";
