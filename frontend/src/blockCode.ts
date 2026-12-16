export const languages = ['C++', 'Java', 'Python'] as const;
export type CodeLanguage = typeof languages[number];

type Translation = {
  javaSignature: string;
  javaBody: string;
  pythonParams: string;
  pythonBody: string;
};

const implementations: Record<string, Translation> = {};

function add(name: string, javaSignature: string, javaBody: string, pythonParams: string, pythonBody: string) {
  implementations[name] = { javaSignature, javaBody, pythonParams, pythonBody };
}

add('keepZeroOrBelow', 'List<Integer> (List<Integer> readings)',
  'return readings.stream().filter(reading -> reading <= 0).toList();',
  'readings', 'return [reading for reading in readings if reading <= 0]');
add('keepBelowZero', 'List<Integer> (List<Integer> readings)',
  'return readings.stream().filter(reading -> reading < 0).toList();',
  'readings', 'return [reading for reading in readings if reading < 0]');
add('countReadings', 'int (List<Integer> readings)', 'return readings.size();', 'readings', 'return len(readings)');
add('sumMoves', 'long (List<Integer> moves)', 'return moves.stream().mapToLong(move -> move).sum();', 'moves', 'return sum(moves)');
add('keepSignedMoves', 'List<Integer> (List<Integer> moves)', 'return new ArrayList<>(moves);', 'moves', 'return list(moves)');
add('toMoveMagnitudes', 'List<Integer> (List<Integer> moves)',
  'return moves.stream().map(Math::abs).toList();', 'moves', 'return [abs(move) for move in moves]');
add('keepScoresAboveThreshold', 'List<Integer> (List<Integer> scores, int passingScore)',
  'return scores.stream().filter(score -> score > passingScore).toList();',
  'scores, passingScore', 'return [score for score in scores if score > passingScore]');
add('keepPassingScores', 'List<Integer> (List<Integer> scores, int passingScore)',
  'return scores.stream().filter(score -> score >= passingScore).toList();',
  'scores, passingScore', 'return [score for score in scores if score >= passingScore]');
add('readFirstScoreOrMinusOne', 'int (List<Integer> scores)',
  'return scores.isEmpty() ? -1 : scores.get(0);', 'scores', 'return scores[0] if scores else -1');

for (const [name, values, reverse] of [
  ['sortDeparturesLateToEarly', 'times', true],
  ['sortDeparturesEarlyToLate', 'times', false],
  ['sortValues', 'values', false],
  ['sortValuesIncreasing', 'values', false],
  ['sortValuesDecreasing', 'values', true],
] as const) {
  add(name, `List<Integer> (List<Integer> ${values})`,
    `return ${values}.stream().sorted(${reverse ? 'Comparator.reverseOrder()' : ''}).toList();`,
    values, `return sorted(${values}${reverse ? ', reverse=True' : ''})`);
}
add('readLastDeparture', 'int (List<Integer> times)', 'return times.getLast();', 'times', 'return times[-1]');
add('keepOriginalOrder', 'List<Integer> (List<Integer> values)', 'return new ArrayList<>(values);', 'values', 'return list(values)');

// Meetings, visits, events, and queries use two-element arrays in Java and tuples in Python.
add('selectNonOverlappingMeetingsInOrder', 'List<int[]> (List<int[]> meetings)', `List<int[]> selected = new ArrayList<>();
for (int[] meeting : meetings) {
    if (selected.isEmpty() || meeting[0] >= selected.getLast()[1]) {
        selected.add(meeting);
    }
}
return selected;`, 'meetings', `selected = []
for meeting in meetings:
    if not selected or meeting[0] >= selected[-1][1]:
        selected.append(meeting)
return selected`);

const byStart = 'Comparator.comparingInt((int[] m) -> m[0]).thenComparingInt(m -> m[1])';
for (const [name, comparator, key] of [
  ['sortMeetingsByStartTime', byStart, ''],
  ['sortMeetingsByDuration', 'Comparator.comparingLong((int[] m) -> (long) m[1] - m[0]).thenComparingInt(m -> m[0])', ', key=lambda m: (m[1] - m[0], m[0])'],
  ['sortMeetingsByEndTime', 'Comparator.comparingInt((int[] m) -> m[1]).thenComparingInt(m -> m[0])', ', key=lambda m: (m[1], m[0])'],
] as const) {
  add(name, 'List<int[]> (List<int[]> meetings)', `return meetings.stream().sorted(${comparator}).toList();`,
    'meetings', `return sorted(meetings${key})`);
}
add('countIntervals', 'int (List<int[]> intervals)', 'return intervals.size();', 'intervals', 'return len(intervals)');
add('mergeOverlappingIntervals', 'List<int[]> (List<int[]> meetings)', `List<int[]> ordered = meetings.stream().sorted(${byStart}).toList();
List<int[]> merged = new ArrayList<>();
for (int[] meeting : ordered) {
    if (merged.isEmpty() || meeting[0] >= merged.getLast()[1]) {
        merged.add(meeting.clone());
    } else {
        int[] last = merged.getLast();
        last[1] = Math.max(last[1], meeting[1]);
    }
}
return merged;`, 'meetings', `merged = []
for start, end in sorted(meetings):
    if not merged or start >= merged[-1][1]:
        merged.append((start, end))
    else:
        previousStart, previousEnd = merged[-1]
        merged[-1] = (previousStart, max(previousEnd, end))
return merged`);

add('sumEachRange', 'List<Long> (List<Integer> values, List<int[]> queries)', `List<Long> answers = new ArrayList<>();
for (int[] query : queries) {
    long sum = 0;
    for (int i = query[0]; i <= query[1]; i++) {
        sum += values.get(i);
    }
    answers.add(sum);
}
return answers;`, 'values, queries', 'return [sum(values[left:right + 1]) for left, right in queries]');
add('answerFromPrefix', 'List<Long> (List<Long> prefix, List<int[]> queries)', `List<Long> answers = new ArrayList<>();
for (int[] query : queries) {
    answers.add(prefix.get(query[1] + 1) - prefix.get(query[0]));
}
return answers;`, 'prefix, queries', 'return [prefix[right + 1] - prefix[left] for left, right in queries]');
for (const [name, values, totals] of [
  ['buildPrefixSums', 'values', 'prefix'],
  ['buildRunningTotals', 'changes', 'totals'],
] as const) {
  add(name, `List<Long> (List<Integer> ${values})`, `List<Long> ${totals} = new ArrayList<>();
${totals}.add(0L);
for (int value : ${values}) {
    ${totals}.add(${totals}.getLast() + value);
}
return ${totals};`, values, `${totals} = [0]
for value in ${values}:
    ${totals}.append(${totals}[-1] + value)
return ${totals}`);
}
add('readTargetDistance', 'long (List<Long> distance, int target)',
  'return distance.get(target);', 'distance, target', 'return distance[target]');
add('buildAdjacencyList', 'List<List<int[]>> (int n, List<int[]> edges)', `List<List<int[]>> graph = new ArrayList<>();
for (int vertex = 0; vertex < n; vertex++) {
    graph.add(new ArrayList<>());
}
for (int[] edge : edges) {
    graph.get(edge[0]).add(new int[]{edge[1], edge[2]});
}
return graph;`, 'n, edges', `graph = [[] for _ in range(n)]
for source, target, weight in edges:
    graph[source].append((target, weight))
return graph`);
add('runBfs', 'List<Long> (List<List<int[]>> graph, int start)', `List<Long> distance = new ArrayList<>(Collections.nCopies(graph.size(), -1L));
Deque<Integer> pending = new ArrayDeque<>();
distance.set(start, 0L);
pending.addLast(start);
while (!pending.isEmpty()) {
    int vertex = pending.removeFirst();
    for (int[] edge : graph.get(vertex)) {
        int next = edge[0];
        if (distance.get(next) != -1) continue;
        distance.set(next, distance.get(vertex) + 1);
        pending.addLast(next);
    }
}
return distance;`, 'graph, start', `from collections import deque

distance = [-1] * len(graph)
distance[start] = 0
pending = deque([start])
while pending:
    vertex = pending.popleft()
    for nextVertex, _ in graph[vertex]:
        if distance[nextVertex] == -1:
            distance[nextVertex] = distance[vertex] + 1
            pending.append(nextVertex)
return distance`);
add('runDijkstra', 'List<Long> (List<List<int[]>> graph, int start)', `record Entry(long cost, int vertex) {}
var pending = new PriorityQueue<Entry>(Comparator.comparingLong(Entry::cost));
List<Long> distance = new ArrayList<>(Collections.nCopies(graph.size(), -1L));
distance.set(start, 0L);
pending.add(new Entry(0, start));
while (!pending.isEmpty()) {
    Entry entry = pending.remove();
    if (entry.cost() != distance.get(entry.vertex())) continue;
    for (int[] edge : graph.get(entry.vertex())) {
        int next = edge[0];
        long candidate = entry.cost() + edge[1];
        if (distance.get(next) != -1 && candidate >= distance.get(next)) continue;
        distance.set(next, candidate);
        pending.add(new Entry(candidate, next));
    }
}
return distance;`, 'graph, start', `from heapq import heappop, heappush

distance = [-1] * len(graph)
distance[start] = 0
pending = [(0, start)]
while pending:
    cost, vertex = heappop(pending)
    if cost != distance[vertex]:
        continue
    for nextVertex, weight in graph[vertex]:
        candidate = cost + weight
        if distance[nextVertex] == -1 or candidate < distance[nextVertex]:
            distance[nextVertex] = candidate
            heappush(pending, (candidate, nextVertex))
return distance`);
add('smallestNeighborGap', 'long (List<Integer> readings)', `long best = Long.MAX_VALUE;
for (int i = 1; i < readings.size(); i++) {
    best = Math.min(best, Math.abs((long) readings.get(i) - readings.get(i - 1)));
}
return best;`, 'readings', `best = (1 << 63) - 1
for i in range(1, len(readings)):
    best = min(best, abs(readings[i] - readings[i - 1]))
return best`);
add('sumBundleCapacity', 'long (List<Integer> stock)', `long total = 0;
for (int i = 0; i < stock.size(); i += 2) {
    total += Math.min(stock.get(i), stock.get(i + 1));
}
return total;`, 'stock', 'return sum(min(stock[i], stock[i + 1]) for i in range(0, len(stock), 2))');
add('restartAtCurrentSnack', 'List<Integer> (List<Integer> prices, long budget)', `List<Integer> lengths = new ArrayList<>();
long total = 0;
int length = 0;
for (int price : prices) {
    total += price;
    length++;
    if (total > budget) {
        total = price <= budget ? price : 0;
        length = price <= budget ? 1 : 0;
    }
    lengths.add(length);
}
return lengths;`, 'prices, budget', `lengths = []
total = length = 0
for price in prices:
    total += price
    length += 1
    if total > budget:
        total = price if price <= budget else 0
        length = 1 if price <= budget else 0
    lengths.append(length)
return lengths`);
add('shrinkUntilAffordable', 'List<Integer> (List<Integer> prices, long budget)', `List<Integer> lengths = new ArrayList<>();
long total = 0;
int left = 0;
for (int right = 0; right < prices.size(); right++) {
    total += prices.get(right);
    while (total > budget) {
        total -= prices.get(left++);
    }
    lengths.add(right + 1 - left);
}
return lengths;`, 'prices, budget', `lengths = []
total = left = 0
for right, price in enumerate(prices):
    total += price
    while total > budget:
        total -= prices[left]
        left += 1
    lengths.append(right + 1 - left)
return lengths`);
add('readLongestWindow', 'int (List<Integer> lengths)',
  'return lengths.isEmpty() ? 0 : Collections.max(lengths);', 'lengths', 'return max(lengths, default=0)');
add('countEndsWithAMatchingStart', 'long (List<Long> totals, long target)', `Set<Long> earlier = new HashSet<>();
long result = 0;
for (long total : totals) {
    if (earlier.contains(total - target)) result++;
    earlier.add(total);
}
return result;`, 'totals, target', `earlier = set()
result = 0
for total in totals:
    if total - target in earlier:
        result += 1
    earlier.add(total)
return result`);
add('countAllMatchingStarts', 'long (List<Long> totals, long target)', `Map<Long, Long> earlier = new HashMap<>();
long result = 0;
for (long total : totals) {
    result += earlier.getOrDefault(total - target, 0L);
    earlier.merge(total, 1L, Long::sum);
}
return result;`, 'totals, target', `earlier = {}
result = 0
for total in totals:
    result += earlier.get(total - target, 0)
    earlier[total] = earlier.get(total, 0) + 1
return result`);
add('makeVisitEvents', 'List<int[]> (List<int[]> visits)', `List<int[]> events = new ArrayList<>();
for (int[] visit : visits) {
    events.add(new int[]{visit[0], 1});
    events.add(new int[]{visit[1], -1});
}
return events;`, 'visits', `events = []
for arrival, departure in visits:
    events.append((arrival, 1))
    events.append((departure, -1))
return events`);
add('orderArrivalsBeforeDepartures', 'List<int[]> (List<int[]> events)', `return events.stream()
    .sorted(Comparator.comparingInt((int[] e) -> e[0]).thenComparingInt(e -> -e[1]))
    .toList();`, 'events', 'return sorted(events, key=lambda event: (event[0], -event[1]))');
add('orderDeparturesBeforeArrivals', 'List<int[]> (List<int[]> events)', `return events.stream()
    .sorted(Comparator.comparingInt((int[] e) -> e[0]).thenComparingInt(e -> e[1]))
    .toList();`, 'events', 'return sorted(events)');
add('readPeakOccupancy', 'int (List<int[]> events)', `int inside = 0;
int peak = 0;
for (int[] event : events) {
    inside += event[1];
    peak = Math.max(peak, inside);
}
return peak;`, 'events', `inside = peak = 0
for _, change in events:
    inside += change
    peak = max(peak, inside)
return peak`);
add('takeCheapestNextLanding', 'List<Integer> (List<Integer> costs)', `List<Integer> energy = new ArrayList<>();
energy.add(0);
int platform = costs.size();
int position = -1;
while (position < platform) {
    if (position + 2 >= platform) {
        energy.add(energy.getLast());
        break;
    }
    int next = position + 1;
    int skip = position + 2;
    position = costs.get(next) <= costs.get(skip) ? next : skip;
    energy.add(energy.getLast() + costs.get(position));
}
return energy;`, 'costs', `energy = [0]
platform = len(costs)
position = -1
while position < platform:
    if position + 2 >= platform:
        energy.append(energy[-1])
        break
    nextPosition = position + 1
    skip = position + 2
    position = nextPosition if costs[nextPosition] <= costs[skip] else skip
    energy.append(energy[-1] + costs[position])
return energy`);
add('findMinimumEnergyAtEachPosition', 'List<Integer> (List<Integer> costs)', `List<Integer> best = new ArrayList<>();
best.add(0);
for (int position = 1; position <= costs.size() + 1; position++) {
    int previous = position == 1 ? best.get(0)
        : Math.min(best.get(position - 1), best.get(position - 2));
    int landingCost = position <= costs.size() ? costs.get(position - 1) : 0;
    best.add(previous + landingCost);
}
return best;`, 'costs', `best = [0]
for position in range(1, len(costs) + 2):
    previous = best[0] if position == 1 else min(best[-1], best[-2])
    landingCost = costs[position - 1] if position <= len(costs) else 0
    best.append(previous + landingCost)
return best`);
add('readPlatformEnergy', 'int (List<Integer> energy)', 'return energy.getLast();', 'energy', 'return energy[-1]');

export function translatedCode(name: string, language: CodeLanguage) {
  const translation = implementations[name];
  if (!translation || language === 'C++') return undefined;
  const indent = (body: string) => body.split('\n').map(line => line ? `    ${line}` : '').join('\n');
  if (language === 'Python') {
    return `def ${name}(${translation.pythonParams}):\n${indent(translation.pythonBody)}`;
  }
  const signature = translation.javaSignature.replace(' (', ` ${name}(`);
  const method = `static ${signature} {\n${indent(translation.javaBody)}\n}`;
  return method;
}
