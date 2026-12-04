// Legacy free-text chat is retired; old cached clients stop polling on 409.
export default function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
 return res.status(409).json({error:'팀 채팅은 숫자키 1~8 매크로로 변경되었습니다. 새로고침하세요.'});
}
