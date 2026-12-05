-- Optional OctoCompass integration in the Tracker quest menu.
-- Usage: lua50 test_compass_menu.lua <path-to-Questie-Octo>
local REPO=arg[1] or "."
local f,p=0,0
local function check(c,n) if c then p=p+1 print("  ok   "..n) else f=f+1 print("  FAIL "..n) end end
QuestieOcto=setmetatable({},{__index=function(t,k) local v=setmetatable({},{__index=function() return function() end end}); rawset(t,k,v); return v end})
function QuestieOcto:RegisterMessage() end
function QuestieOcto:SendMessage() end
local printed={}
function QuestieOcto:Print(m) table.insert(printed,m) end
UIParent={}; function CreateFrame() return setmetatable({},{__index=function() return function() end end}) end
local buttons={}
function UIDropDownMenu_CreateInfo() return {} end
function UIDropDownMenu_AddButton(info) table.insert(buttons,info) end
C_Map={ GetBestMapForUnit=function() return 148 end,
        GetPlayerMapPosition=function() return {x=0.40,y=0.40} end }
QuestieOcto.Map.GetTrackerTargets=function(_,qid,idx)
  if idx==1 then return { {x=80,y=80,mapID=148}, {x=42,y=41,mapID=148}, {x=10,y=10,mapID=141} } end
  if idx==nil then return { {x=55,y=60,mapID=148} } end
  return {}
end
QuestieOcto.Map.CanShowTrackerObjective=function() return true end
QuestieOcto.Map.CanShowTrackerFinisher=function() return true end
local ok,err=pcall(dofile,REPO.."/Tracker/TrackerFrame.lua")
if not ok then print("load failed: "..tostring(err)) os.exit(1) end
local T=QuestieOcto.TrackerFrame

print("Without OctoCompass the menu is unchanged")
OctoCompass=nil
T.contextQuest={id=4740,title="WANTED: Murkdeep!",complete=false}
T.contextObjectives={{index=1,text="Murkdeep slain: 0/1"}}
buttons={}; UIDROPDOWNMENU_MENU_VALUE="objective:1"; T:InitializeQuestMenu(3)
local hasCompass=false
for _,b in ipairs(buttons) do if b.text=="Set Compass Waypoint" then hasCompass=true end end
check(not hasCompass,"no compass entry")

print("With OctoCompass")
local added={}
OctoCompass={ AddWaypoint=function(_,m,x,y,o) table.insert(added,{m=m,x=x,y=y,o=o}) return table.getn(added) end }
buttons={}; T:InitializeQuestMenu(3)
hasCompass=false
for _,b in ipairs(buttons) do if b.text=="Set Compass Waypoint" then hasCompass=true end end
check(hasCompass,"objective submenu offers Set Compass Waypoint")
T:ContextCompass(4740,1)
local w=added[1]
check(w and w.m==148 and math.abs(w.x-0.42)<1e-9 and math.abs(w.y-0.41)<1e-9,"nearest target on the player's map")
check(w and w.o.owner=="user" and w.o.key=="questie-menu","player's own waypoint, replaced by the next menu pick")
check(w and string.find(w.o.title,"Murkdeep slain",1,true)~=nil,"titled with the objective")
T.contextQuest.complete=true
buttons={}; T:InitializeQuestMenu(1)
hasCompass=false
for _,b in ipairs(buttons) do if b.text=="Set Compass Waypoint" then hasCompass=true end end
check(hasCompass,"completed quest offers it for the turn-in")
T:ContextCompass(4740,nil)
check(added[2] and string.find(added[2].o.title,"(turn in)",1,true)~=nil,"turn-in waypoint titled")
QuestieOcto.Map.GetTrackerTargets=function() return {} end
T:ContextCompass(4740,2)
check(table.getn(added)==2 and printed[table.getn(printed)]~=nil,"no location: message, no waypoint")
print(p.." passed, "..f.." failed") if f>0 then os.exit(1) end
