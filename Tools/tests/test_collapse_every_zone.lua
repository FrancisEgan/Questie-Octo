-- Regression test: every quest-log zone can be collapsed while the Quest Log
-- is open. The stock QuestLog_SetFirstValidSelection selects row 1 when no
-- quest row exists; selecting a header expands it (FrameXML behaviour seen
-- in game), so the last zone reopened instantly.
-- Usage: lua50 test_collapse_every_zone.lua <path-to-Questie-Octo>
local REPO = arg[1] or "."
local failures, passes = 0, 0
local function check(c, n) if c then passes = passes + 1; print("  ok   " .. n) else failures = failures + 1; print("  FAIL " .. n) end end

local LOG = { { header = "Darkshore", collapsed = false, quests = { "Cave Mushrooms" } },
              { header = "Warsong Gulch", collapsed = false, quests = { "Fight for Warsong Gulch" } } }
local function rows()
  local r = {}
  for _, h in ipairs(LOG) do
    table.insert(r, { h = h })
    if not h.collapsed then for _, q in ipairs(h.quests) do table.insert(r, { q = q }) end end
  end
  return r
end
function GetNumQuestLogEntries() local n = table.getn(rows()); return n, n end
function GetQuestLogTitle(i)
  local r = rows()[i]; if not r then return nil end
  if r.h then return r.h.header, 0, nil, 1, r.h.collapsed and 1 or nil end
  return r.q, 10, nil, nil, nil
end
local selected
-- Stock FrameXML behaviour (as traced): select first non-header, else row 1;
-- selecting a collapsed header expands it.
function QuestLog_SetFirstValidSelection()
  local pick = 1
  for i = 1, GetNumQuestLogEntries() do local _, _, _, isHeader = GetQuestLogTitle(i); if not isHeader then pick = i; break end end
  selected = pick
  local r = rows()[pick]
  if r and r.h and r.h.collapsed then r.h.collapsed = false end
end
function QuestLog_Update() end

QuestieOcto = { QuestLogEnhancements = {} }
function QuestieOcto:RegisterMessage() end
function QuestieOcto:SendMessage() end
local chunk, err = loadfile(REPO .. "/UI/QuestLogEnhancements.lua"); if not chunk then error(err) end
chunk()
local Q = QuestieOcto.QuestLogEnhancements
Q:InstallFirstSelectionGuard()

print("With a quest row present the stock selection runs")
LOG[1].collapsed = true
QuestLog_SetFirstValidSelection()
check(selected == 3, "first quest row selected (" .. tostring(selected) .. ")")

print("Collapsing the last zone")
LOG[2].collapsed = true; selected = nil
QuestLog_SetFirstValidSelection()
check(LOG[1].collapsed and LOG[2].collapsed, "every zone stays collapsed")
check(selected == nil, "no header row was selected")
check(Q.stats and Q.stats.allCollapsedSelectionsSkipped == 1, "skip recorded in stats")

print("Expanding again restores normal selection")
LOG[2].collapsed = false
QuestLog_SetFirstValidSelection()
check(selected == 3, "quest row selected again")

print(string.format("\n%d passed, %d failed", passes, failures))
if failures > 0 then os.exit(1) end
