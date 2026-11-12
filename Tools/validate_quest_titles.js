// Exercise the shipped quest-log, tracker and tooltip paths with a ptBR client.
const fs=require('node:fs'),path=require('node:path');
const {luaparse}=require('./lua-data');
let fengari;
try {fengari=require('fengari');} catch (_) {fengari=require('../../.test-tools/node_modules/fengari');}
const {lua,lauxlib,lualib,to_luastring,to_jsstring}=fengari;
const L=lauxlib.luaL_newstate();
lualib.luaL_openlibs(L);
function execute(source,name) {
  let status=lauxlib.luaL_loadbuffer(L,to_luastring(source),null,to_luastring(name));
  if(status===0) status=lua.lua_pcall(L,0,0,0);
  if(status!==0) throw Error(name+': '+to_jsstring(lua.lua_tostring(L,-1)));
}
execute(`
table.getn=function(t) return #t end
string.gfind=string.gmatch
QuestieOcto={RegisterMessage=function() end,SendMessage=function() end}
QuestieOcto.RuntimePFDB={quests={data={[6]={lvl=1}},loc={[6]={T='Bounty on Garrick Padfoot'}}}}
QuestieOcto.Scheduler={Enqueue=function(_,f) f() end,After=function() end}
options={trackerAutoTrack=true,trackerShowCompleted=true,enableTooltips=true}
QuestieOcto.MinimapSettings={Get=function(_,key) return options[key] end}
function GetBuildInfo() return '', '', '', 11200 end
function GetTime() return 0 end
function GetLocale() return 'ptBR' end
function GetNumQuestLeaderBoards() return 0 end
nativeTitle='Recompensa por Garrick Padfoot'
headerCollapsed=false
onQuest=true
function GetNumQuestLogEntries() return (onQuest and not headerCollapsed) and 2 or 1,onQuest and 1 or 0 end
function GetQuestLogTitle(index)
  if index==1 then return 'Floresta de Elwynn',0,nil,true,headerCollapsed end
  if onQuest and not headerCollapsed and index==2 then return nativeTitle,1,nil,false,false,nil end
end
C_QuestLog={
  GetQuestIDForLogIndex=function(index) if index==2 and onQuest and not headerCollapsed then return 6 end end,
  IsOnQuest=function(id) return id==6 and onQuest end
}
QuestLogFrame={IsShown=function() return true end}
QUESTS_DISPLAYED=2
QuestLogTitle2={IsShown=function() return onQuest and not headerCollapsed end,SetText=function(_,s) displayedTitle=s end}
function getglobal(name) return _G[name] end
function NewTooltip()
  return {
    lines={},
    AddLine=function(self,text) table.insert(self.lines,text) end,
    AddDoubleLine=function(self,text) table.insert(self.lines,text) end,
    SetText=function(self,text) self.lines={text} end,
    ClearLines=function(self) self.lines={} end,
    SetOwner=function() end,Show=function() end,Hide=function() end
  }
end
GameTooltip=NewTooltip()
WorldMapTooltip=NewTooltip()
WorldMapButton={}
pin={displayName='Garrick Padfoot',sourceKind='creature',sourceID=103,
  entries={{node={questID=6,role='complete',sourceKind='creature',sourceID=103}}},
  GetParent=function() return WorldMapButton end}
`, 'fixtures');
for(const file of ['API/ClassicAPI.lua','Database/LegacyPFDB.lua','Database/Database.lua',
  'Database/QuestModel.lua','Quest/QuestLog.lua','Tracker/TrackerDriver.lua',
  'UI/QuestLogEnhancements.lua','UI/QuestLinkTooltip.lua','Map/Tooltips.lua']) {
  const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  luaparse.parse(source,{luaVersion:'5.1'});
  execute(source,file);
}
execute(`
QuestieOcto.API.valid=true
local QL=QuestieOcto.QuestLog
local QM=QuestieOcto.QuestModel
local DB=QuestieOcto.DatabaseAPI
local function checkTracker(expected)
  QuestieOcto.TrackerDriver:Rebuild()
  assert(QuestieOcto.TrackerDriver.tracked[6].title==expected,'tracker title changed')
end
local function checkTooltips(expected)
  -- Ordinary clustered/full map pins and minimap pins use the same title path.
  for _,full in ipairs({false,true}) do
    pin.fullNode=full
    for _,parent in ipairs({WorldMapButton,{}}) do
      pin.GetParent=function() return parent end
      local tooltip=parent==WorldMapButton and WorldMapTooltip or GameTooltip
      QuestieOcto.Tooltips:Show(pin)
      assert(tooltip.lines[2]==expected,'map/minimap title: '..tostring(tooltip.lines[2]))
    end
  end
  local tooltip=NewTooltip()
  assert(QuestieOcto.QuestLinkTooltip:PopulateQuestHoverTooltip(tooltip,6))
  local hoverTitle=string.gsub(expected,' %(%d+%)$','')
  assert(tooltip.lines[1]==hoverTitle,'Shift-hover title changed')
  tooltip=NewTooltip()
  assert(QuestieOcto.QuestLinkTooltip:PopulateQuestTooltip(tooltip,6))
  local plain=string.gsub(expected,'^%[%d+%+?%] ','')
  plain=string.gsub(plain,' %(%d+%)$','')
  assert(tooltip.lines[1]==plain,'chat quest tooltip title changed')
end

-- Login can publish a native snapshot before the English database is ready.
QL:Refresh(true)
checkTracker(nativeTitle)
QuestieOcto.Database.ready=true
DB.ready=true
local cached=QM:Get(6)
assert(cached.title=='Bounty on Garrick Padfoot')
QL:Refresh(true)
checkTracker(nativeTitle)
QuestieOcto.QuestLogEnhancements:Refresh()
assert(displayedTitle==nativeTitle,'Quest Log replaced native title')
checkTooltips(nativeTitle)

-- A later click/update must still preserve accents and level/ID decorations.
nativeTitle='Recompensa pela cabeça de Garrick'
options.questLogShowLevels=true
options.enableTooltipsQuestLevel=true
options.enableTooltipsQuestID=true
QL:Refresh(true)
checkTracker(nativeTitle)
QuestieOcto.QuestLogEnhancements:Refresh()
assert(displayedTitle=='[1] '..nativeTitle)
checkTooltips('[1] '..nativeTitle..' (6)')

-- Missing/empty active titles use the database without modifying its cache.
for _,missing in ipairs({false,''}) do
  QL.active[6].title=missing or nil
  checkTooltips('[1] Bounty on Garrick Padfoot (6)')
end
QL.active[6].title=nativeTitle

-- Hidden native rows retain their localized active title without rereading them.
headerCollapsed=true
QL:Refresh(true)
assert(QL.active[6].collapsed and QL.active[6].title==nativeTitle)
checkTooltips('[1] '..nativeTitle..' (6)')
headerCollapsed=false
QL:Refresh(true)
checkTracker(nativeTitle)

-- Removing the quest restores the English fallback, even with a warm model cache.
onQuest=false
QL:Refresh(true)
assert(QL.active[6]==nil)
checkTooltips('[1] Bounty on Garrick Padfoot (6)')
assert(QM:Get(6)==cached and cached.title=='Bounty on Garrick Padfoot')
assert(DB:GetQuestTitle(6)=='Bounty on Garrick Padfoot')
assert(DB:GetQuestSearchTitle(6)=='bounty on garrick padfoot')

-- Accepting a previously cached available quest picks up its native title.
onQuest=true
QL:Refresh(true)
checkTracker(nativeTitle)
checkTooltips('[1] '..nativeTitle..' (6)')

-- English client titles continue to work through the same active path.
nativeTitle='Bounty on Garrick Padfoot'
QL:Refresh(true)
checkTracker(nativeTitle)
checkTooltips('[1] '..nativeTitle..' (6)')
`, 'localization regression');
console.log('Quest title validation passed (login, refresh, decorations, collapsed headers, cached tooltips and English fallback; Lua syntax checked).');
