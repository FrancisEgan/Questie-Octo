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
execute(`
local DB=QuestieOcto.DatabaseAPI
local QL=QuestieOcto.QuestLog
local runtime=QuestieOcto.RuntimePFDB
runtime.items={loc={[10438]="Felix's Box"}}
runtime.objects={loc={[148499]="Felix's Box"}}
runtime.units={loc={[103]='Garrick Padfoot'}}
runtime.quests.data[6].obj={I={10438}}
QuestieOcto.QuestModel:Clear()
nativeTitle='Um Dia Na Vida de um Refugiado'
local objectiveText='Caixa de Félix: 0/1'
local fulfilled=0
function GetQuestLogLeaderBoardID() return 10438 end
function GetNumQuestLeaderBoards() return 1 end
C_QuestLog.GetQuestObjectives=function()
  return {{text=objectiveText,type='item',numFulfilled=fulfilled,numRequired=1}}
end
local cachedItemName,cachedObjectName,cachedCreatureName
local itemCached=true
C_Item={
  IsItemDataCachedByID=function() return itemCached end,
  GetItemNameByID=function() assert(itemCached,'queried an uncached packaged item') return cachedItemName end
}
C_GameObjectInfo={GetGameObjectInfoByID=function()
  if cachedObjectName~=nil then return {name=cachedObjectName} end
end}
C_CreatureInfo={GetCreatureInfoByID=function()
  if cachedCreatureName~=nil then return {name=cachedCreatureName} end
end}
local node={questID=6,role='objectiveItemSource',sourceKind='gameObject',sourceID=148499,
  objectiveIndex=1,objectiveText="Felix's Box: 0/1",itemID=10438,itemName="Felix's Box"}
pin={displayName="Felix's Box",sourceKind='gameObject',sourceID=148499,entries={{node=node}}}
options.enableTooltipsQuestLevel=false
options.enableTooltipsQuestID=false
local function checkObjectiveTooltips(sourceName,expectedObjective)
  for _,full in ipairs({false,true}) do
    pin.fullNode=full
    for _,parent in ipairs({WorldMapButton,{}}) do
      pin.GetParent=function() return parent end
      local tooltip=parent==WorldMapButton and WorldMapTooltip or GameTooltip
      QuestieOcto.Tooltips:Show(pin)
      assert(tooltip.lines[1]==sourceName,'marker source name: '..tostring(tooltip.lines[1]))
      assert(tooltip.lines[2]==nativeTitle,'localized quest title changed')
      assert(tooltip.lines[3]=='  '..expectedObjective,'marker objective: '..tostring(tooltip.lines[3]))
    end
  end
end

-- Keep native translated objectives even before item/object cache data arrives.
QL:Refresh(true)
assert(QL.active[6].objectives[1].text==objectiveText,'native objective overwritten')
checkObjectiveTooltips("Felix's Box",objectiveText)

-- Cache fills after the pin is built: re-hover must show translated names.
cachedItemName='Caixa de Félix'
cachedObjectName='Caixa de Félix'
cachedCreatureName='Garrick em português'
assert(DB:GetItemName(10438)==cachedItemName,'packaged item name hid client translation')
assert(DB:GetObjectName(148499)==cachedObjectName,'packaged object name hid client translation')
assert(DB:GetCreatureName(103)==cachedCreatureName,'packaged creature name hid client translation')
checkObjectiveTooltips(cachedObjectName,objectiveText)

-- Creature headers also resolve at hover time; authored encounter names survive.
pin.sourceKind='creature' pin.sourceID=103 node.sourceKind='creature' node.sourceID=103
checkObjectiveTooltips(cachedCreatureName,objectiveText)
node.scriptedEncounterNote='Interact with the event source'
pin.displayName='Authored encounter source'
pin.GetParent=function() return WorldMapButton end
QuestieOcto.Tooltips:Show(pin)
assert(WorldMapTooltip.lines[1]=='Authored encounter source')
node.scriptedEncounterNote=nil
pin.sourceKind='gameObject' pin.sourceID=148499 node.sourceKind='gameObject' node.sourceID=148499
pin.displayName="Felix's Box"

-- Preferring client names must not warm all packaged items during a map build.
itemCached=false
assert(DB:GetItemName(10438)=="Felix's Box")
itemCached=true

-- Counters and labels update without rebuilding the old English pin snapshot.
objectiveText='Caixa de Félix: 1/1'
fulfilled=1
QL:Refresh(true)
checkObjectiveTooltips(cachedObjectName,objectiveText)
headerCollapsed=true
QL:Refresh(true)
checkObjectiveTooltips(cachedObjectName,objectiveText)
headerCollapsed=false

-- An incomplete current read must not replace a previously settled translation.
objectiveText=': 1/1'
cachedItemName=nil
QL:Refresh(true)
checkObjectiveTooltips(cachedObjectName,'Caixa de Félix: 1/1')

-- The older leaderboard-only path preserves translated text too.
C_QuestLog.GetQuestObjectives=nil
objectiveText='Caixa de Félix: 0/1'
GetQuestLogLeaderBoard=function() return objectiveText,'item',false end
QL:Refresh(true)
checkObjectiveTooltips(cachedObjectName,objectiveText)

-- With no settled prior label, repair a counter-only row using its live ID.
QL.active={}
objectiveText=': 0/1'
cachedItemName='Caixa de Félix'
QL:Refresh(true)
assert(QL.active[6].objectives[1].rawTextIncomplete)
checkObjectiveTooltips(cachedObjectName,'Caixa de Félix: 0/1')
cachedItemName=nil
QL.active={}
QL:Refresh(true)
checkObjectiveTooltips(cachedObjectName,"Felix's Box: 0/1")

-- Cold/empty/absent APIs fall back to packaged names; fallback is not cached.
cachedObjectName=''
cachedCreatureName=''
assert(DB:GetItemName(10438)=="Felix's Box")
assert(DB:GetObjectName(148499)=="Felix's Box")
assert(DB:GetCreatureName(103)=='Garrick Padfoot')
GetItemInfo=function() return 'Caixa do cache padrão' end
assert(DB:GetItemName(10438)=='Caixa do cache padrão')
GetItemInfo=nil
C_Item.IsItemDataCachedByID=nil
assert(DB:GetItemName(10438)=="Felix's Box")
C_Item=nil C_GameObjectInfo=nil C_CreatureInfo=nil
assert(DB:GetItemName(10438)=="Felix's Box")
assert(DB:GetObjectName(148499)=="Felix's Box")
assert(DB:GetCreatureName(103)=='Garrick Padfoot')
assert(DB:GetItemName(99999)=='Item 99999')
assert(DB:GetObjectName(99999)=='Object 99999')
assert(DB:GetCreatureName(99999)=='Creature 99999')
`, 'objective localization regression');
console.log('Quest localization validation passed (titles, native objectives, cached marker names, map/minimap, collapsed headers and English fallback; Lua syntax checked).');
