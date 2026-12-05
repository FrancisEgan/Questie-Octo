-- Regression test: opt-in "Hide Markers for Collapsed Zones".
-- Runs Map/Nodes.lua under Lua 5.0 with stubbed dependencies.
-- Usage: lua50 test_collapsed_zone_markers.lua <path-to-Questie-Octo>

local REPO = arg[1] or "."
local failures, passes = 0, 0
local function check(cond, name)
  if cond then passes = passes + 1; print("  ok   " .. name)
  else failures = failures + 1; print("  FAIL " .. name) end
end

local handlers, sent = {}, {}
local setting = false
QuestieOctoDB = { tracker = { collapsedZones = {} } }
QuestieOcto = {}
function QuestieOcto:RegisterMessage(msg, obj, method) handlers[msg] = function(...) obj[method](obj, unpack(arg)) end end
function QuestieOcto:SendMessage(msg, a, b)
  table.insert(sent, msg)
  if handlers[msg] then handlers[msg](a, b) end
end
QuestieOcto.MinimapSettings = { Get = function(_, key) if key == "hideCollapsedZoneMarkers" then return setting end end }
QuestieOcto.Scheduler = { Enqueue = function(_, fn) fn() end, After = function(_, _, fn) fn() end }
QuestieOcto.QuestLog = {
  active = {
    [100] = { id = 100, zoneGroup = "Darkshore", complete = false },   -- objective quest
    [200] = { id = 200, zoneGroup = "Teldrassil", complete = true },   -- turn-in quest
  },
  collapsed = {},
}
function QuestieOcto.QuestLog:IsQuestCollapsed(id) return self.collapsed[id] and true or false end
local COORD = { { 50, 50, 148, 0 } }
QuestieOcto.QuestModel = { Get = function(_, id)
  return { id = id, finishes = { creature = { 9000 + id } }, objectives = {} }
end }
QuestieOcto.DatabaseAPI = setmetatable({}, { __index = function(_, k)
  if k == "GetCreatureCoords" or k == "GetObjectCoords" then return function() return COORD end end
  return function() return nil end
end })
QuestieOcto.Objectives = { ready = true, byQuest = {
  [100] = { creature = { { id = 555, complete = false } }, gameObject = {}, item = {}, areaTrigger = {} },
} }

local chunk, err = loadfile(REPO .. "/Map/Nodes.lua")
if not chunk then error(err) end
chunk()
local N = QuestieOcto.Nodes
N.ready = true

local function markers(id) local n = N:GetQuestNodes(id); return n and table.getn(n) or 0 end
local function refresh() N:RefreshQuests({ [100] = true, [200] = true }) end

print("Option off (default): collapsing changes nothing")
refresh()
check(markers(100) == 1 and markers(200) == 1, "both quests have markers")
QuestieOcto.QuestLog.collapsed[100] = true
QuestieOctoDB.tracker.collapsedZones["Teldrassil"] = true
refresh()
check(markers(100) == 1 and markers(200) == 1, "markers stay with option off")

print("Option on")
setting = true
QuestieOcto:SendMessage("QUEST_LOG_COLLAPSE_STATE_CHANGED")
check(markers(100) == 0, "quest-log-collapsed quest hides its objective markers")
check(markers(200) == 0, "tracker-collapsed zone hides its turn-in markers")

print("Expanding shows markers again")
QuestieOcto.QuestLog.collapsed[100] = nil
QuestieOctoDB.tracker.collapsedZones["Teldrassil"] = nil
QuestieOcto:SendMessage("QUEST_LOG_COLLAPSE_STATE_CHANGED")
check(markers(100) == 1 and markers(200) == 1, "markers restored")

print("Hidden (collapsed-header) quest state also counts")
QuestieOcto.QuestLog.active[100].collapsed = true
QuestieOcto:SendMessage("QUEST_LOG_COLLAPSE_STATE_CHANGED")
check(markers(100) == 0, "state.collapsed hides markers")

print(string.format("\n%d passed, %d failed", passes, failures))
if failures > 0 then os.exit(1) end
