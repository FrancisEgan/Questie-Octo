-- Regression test: quests hidden under collapsed quest-log headers must stay
-- "active" for Questie-Octo (otherwise they are drawn as available "!"),
-- WITHOUT Questie ever expanding, collapsing or reselecting quest-log rows
-- (doing so fires QUEST_LOG_UPDATE mid-operation, other addons react and the
-- Quest Log flickers / headers reopen -- seen in game).
-- Runs under a real Lua 5.0 interpreter with a mocked 1.12 quest log.
-- Usage: lua50 test_collapsed_headers.lua <path-to-Questie-Octo>

local REPO = arg[1] or "."
local failures, passes = 0, 0
local function check(cond, name)
  if cond then passes = passes + 1; print("  ok   " .. name)
  else failures = failures + 1; print("  FAIL " .. name) end
end

---------------------------------------------------------------- mock client
local LOG = {}     -- { {header=, collapsed=, quests={ {id=,title=,level=} }} }
local NOW = 100
local touched = 0  -- expand/collapse/select calls made by Questie

local function visibleRows()
  local rows = {}
  for _, h in ipairs(LOG) do
    if table.getn(h.quests) > 0 then
      table.insert(rows, { header = true, h = h })
      if not h.collapsed then
        for _, q in ipairs(h.quests) do table.insert(rows, { q = q, h = h }) end
      end
    end
  end
  return rows
end

function GetNumQuestLogEntries() local n = table.getn(visibleRows()); return n, n end
function GetQuestLogTitle(i)
  local r = visibleRows()[i]
  if not r then return nil end
  if r.header then return r.h.header, 0, nil, 1, r.h.collapsed and 1 or nil, nil end
  return r.q.title, r.q.level, nil, nil, nil, r.q.complete
end
-- The player's own clicks (not counted).
local function userCollapse(name) for _, h in ipairs(LOG) do if h.header == name then h.collapsed = true end end end
local function userExpand(name) for _, h in ipairs(LOG) do if h.header == name then h.collapsed = false end end end
function ExpandQuestHeader() touched = touched + 1 end
function CollapseQuestHeader() touched = touched + 1 end
function SelectQuestLogEntry() touched = touched + 1 end
function GetQuestLogSelection() return 0 end
function GetBuildInfo() return "1.12.1", "5875", "Sep 19 2006", 11200 end
function GetTime() return NOW end
function GetNumQuestLeaderBoards() return 1 end
UIParent = {}
function CreateFrame()
  local f = {}
  function f:RegisterEvent() end
  function f:SetScript(_, fn) f.onEvent = fn end
  return f
end

---------------------------------------------------------------- mock Questie
local queue = {}
QuestieOcto = {}
QuestieOctoDB = {}
function QuestieOcto:SendMessage() end
function QuestieOcto:RegisterMessage() end
QuestieOcto.Scheduler = {
  Enqueue = function(_, fn) table.insert(queue, fn) end,
  After   = function(_, delay, fn) table.insert(queue, function() NOW = NOW + (delay or 0); fn() end) end,
}
local KNOWN = { [456] = "The Balance of Nature", [457] = "The Balance of Nature II",
                [458] = "The Woodland Protector", [947] = "Cave Mushrooms" }
QuestieOcto.QuestModel = { Get = function(_, id) return KNOWN[id] and { id = id } or nil end }
QuestieOcto.DatabaseAPI = { GetQuestTitle = function(_, id) return KNOWN[id] end, IsReady = function() return false end }
QuestieOcto.API = {
  GetQuestLogInfo = function(_, i)
    local title, level, tag, isHeader, isCollapsed, isComplete = GetQuestLogTitle(i)
    if not title then return nil end
    local r = visibleRows()[i]
    return { title = title, level = level, tag = tag, isHeader = isHeader and true or false,
             isCollapsed = isCollapsed and true or false, isComplete = isComplete,
             questID = r and r.q and r.q.id }
  end,
  GetQuestIDForLogIndex = function(_, i) local r = visibleRows()[i]; return r and r.q and r.q.id end,
  GetQuestObjectives = function() return {} end,
  IsOnQuest = function() return false end,   -- assume ClassicAPI cannot see collapsed quests
}

local function drain()
  local guard = 0
  while table.getn(queue) > 0 do
    guard = guard + 1; if guard > 10000 then error("scheduler did not settle") end
    local fn = table.remove(queue, 1); fn()
  end
end

---------------------------------------------------------------- load module
local function load()
  QuestieOcto.QuestLog = nil
  local chunk, err = loadfile(REPO .. "/Quest/QuestLog.lua")
  if not chunk then error(err) end
  chunk()
  local QL = QuestieOcto.QuestLog
  QL.stats = QL.stats or {}
  QL:Start()
  return QL
end
local QL = load()
local function fire(ev, a1, a2) event = ev; arg1 = a1; arg2 = a2; QL.frame.onEvent(); drain() end
local function refresh() QL:Refresh(true); drain() end

LOG = {
  { header = "Teldrassil", collapsed = false,
    quests = { { id = 456, title = KNOWN[456], level = 2 }, { id = 457, title = KNOWN[457], level = 4 } } },
  { header = "Darkshore", collapsed = false, quests = { { id = 947, title = KNOWN[947], level = 18 } } },
}

---------------------------------------------------------------- scenarios
print("1: login with everything expanded")
refresh()
check(QL:IsOnQuest(456) and QL:IsOnQuest(457) and QL:IsOnQuest(947), "all quests active")
check(QuestieOctoDB.questLogActive and QuestieOctoDB.questLogActive[456]
      and QuestieOctoDB.questLogActive[456].zoneGroup == "Teldrassil", "active quests remembered with their zone")

print("2: player collapses Teldrassil")
userCollapse("Teldrassil"); refresh()
check(QL:IsOnQuest(456) and QL:IsOnQuest(457), "hidden quests stay active")

print("3: /reload with Teldrassil still collapsed (in-memory cache gone)")
QL = load(); refresh()
check(QL:IsOnQuest(456) and QL:IsOnQuest(457), "hidden quests active after reload")
check(QL:IsOnQuest(947), "visible quest active")
check(QL.active[456] and QL.active[456].collapsed == true, "marked collapsed (tracker/markers can honour it)")

print("4: player collapses EVERY zone, then reloads")
userCollapse("Darkshore"); refresh()
QL = load(); refresh()
check(QL:IsOnQuest(456) and QL:IsOnQuest(457) and QL:IsOnQuest(947), "all quests active with every zone collapsed")
check(LOG[1].collapsed and LOG[2].collapsed, "Questie left every zone collapsed")

print("5: accept a quest straight into the collapsed zone")
NOW = NOW + 30
table.insert(LOG[1].quests, { id = 458, title = KNOWN[458], level = 5 })
fire("QUEST_ACCEPTED", 3, 458); refresh()
NOW = NOW + 30; refresh()   -- well past the accept grace period
check(QL:IsOnQuest(458), "accepted hidden quest active")
QL = load(); refresh()
check(QL:IsOnQuest(458), "and still after reload")

print("6: abandon a hidden quest")
table.remove(LOG[1].quests, 1)   -- 456 gone
fire("QUEST_REMOVED", 456); refresh()
check(not QL:IsOnQuest(456), "abandoned hidden quest dropped")
check(QL:IsOnQuest(457), "others kept")

print("7: turn in a hidden quest")
table.remove(LOG[1].quests, 1)   -- 457 gone
fire("QUEST_TURNED_IN", 457); refresh()
check(not QL:IsOnQuest(457), "turned-in hidden quest dropped")

print("8: player expands a zone: missing quests are dropped, present ones read live")
QuestieOctoDB.questLogActive[999] = { title = "Ghost", zoneGroup = "Teldrassil", status = 0 }
userExpand("Teldrassil"); refresh()
check(not QL:IsOnQuest(999), "stale stored quest under an expanded zone dropped")
check(QL:IsOnQuest(458) and not QL.active[458].collapsed, "visible quest read normally")

print("9: Questie never touched the quest log")
check(touched == 0, "no ExpandQuestHeader/CollapseQuestHeader/SelectQuestLogEntry calls (" .. touched .. ")")

print(string.format("\n%d passed, %d failed", passes, failures))
if failures > 0 then os.exit(1) end
