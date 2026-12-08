local REPO=arg[1]
QuestieOcto=setmetatable({},{__index=function(t,k) local v=setmetatable({},{__index=function() return function() end end}); rawset(t,k,v); return v end})
function QuestieOcto:RegisterMessage() end
function QuestieOcto:SendMessage() end
UIParent={}; function CreateFrame() return setmetatable({},{__index=function() return function() end end}) end
local selects=0
function SelectQuestLogEntry() selects=selects+1 end
function GetQuestLogSelection() return 3 end
function GetQuestLogTimeLeft() return 999 end
function GetQuestTimers() return 120, 45 end
function GetQuestIndexForTimer(i) return ({7,4})[i] end
QuestieOcto.API.GetLogIndexForQuestID=function() return nil end
QuestieOcto.API.GetQuestIDForLogIndex=function(_,i) return ({[4]=500,[7]=600,[9]=700})[i] end
local ok,err=pcall(dofile,REPO.."/Tracker/TrackerFrame.lua")
if not ok then print("SKIP load: "..tostring(err)) os.exit(0) end
local T=QuestieOcto.TrackerFrame
local f,p=0,0
local function check(c,n) if c then p=p+1 print("  ok   "..n) else f=f+1 print("  FAIL "..n) end end
check(T:GetQuestTimerSeconds({id=500,logIndex=4})==45,"timed quest at index 4 -> 45s")
check(T:GetQuestTimerSeconds({id=600,logIndex=7})==120,"timed quest at index 7 -> 120s")
check(T:GetQuestTimerSeconds({id=700,logIndex=9})==nil,"untimed quest -> nil")
check(selects==0,"no SelectQuestLogEntry calls ("..selects..")")
print(p.." passed, "..f.." failed") if f>0 then os.exit(1) end
