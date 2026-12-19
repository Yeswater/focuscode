export type JavaCompletionKind = "keyword" | "type" | "method" | "snippet";

export type JavaCompletion = {
  label: string;
  detail: string;
  insert: string;
  kind: JavaCompletionKind;
};

function keyword(label: string): JavaCompletion {
  return {
    label,
    detail: "Java 关键字",
    insert: `${label} `,
    kind: "keyword",
  };
}

function type(label: string, insert = `${label} `): JavaCompletion {
  return { label, detail: "Java 类型", insert, kind: "type" };
}

function method(label: string, detail: string, insert: string): JavaCompletion {
  return { label, detail, insert, kind: "method" };
}

function snippet(label: string, detail: string, insert: string): JavaCompletion {
  return { label, detail, insert, kind: "snippet" };
}

export const JAVA_COMPLETIONS: JavaCompletion[] = [
  keyword("public"),
  keyword("private"),
  keyword("protected"),
  keyword("static"),
  keyword("final"),
  keyword("class"),
  keyword("return"),
  keyword("if"),
  keyword("else"),
  keyword("for"),
  keyword("while"),
  keyword("switch"),
  keyword("case"),
  keyword("break"),
  keyword("continue"),
  keyword("new"),
  keyword("try"),
  keyword("catch"),
  keyword("throw"),
  keyword("throws"),
  keyword("void"),
  keyword("int"),
  keyword("long"),
  keyword("double"),
  keyword("boolean"),
  keyword("char"),
  keyword("true"),
  keyword("false"),
  keyword("null"),
  keyword("this"),
  keyword("instanceof"),
  keyword("extends"),
  keyword("implements"),
  type("String"),
  type("StringBuilder", "StringBuilder "),
  type("Integer"),
  type("Long"),
  type("Double"),
  type("Boolean"),
  type("Character"),
  type("List", "List<Integer> "),
  type("ArrayList", "ArrayList<>"),
  type("LinkedList", "LinkedList<>"),
  type("Map", "Map<Integer, Integer> "),
  type("HashMap", "HashMap<>"),
  type("Set", "Set<Integer> "),
  type("HashSet", "HashSet<>"),
  type("Queue", "Queue<Integer> "),
  type("Deque", "Deque<Integer> "),
  type("ArrayDeque", "ArrayDeque<>"),
  type("PriorityQueue", "PriorityQueue<>"),
  type("Stack", "Stack<Integer> "),
  type("Arrays"),
  type("Collections"),
  type("Math"),
  type("System"),
  method("Arrays.sort", "数组排序", "Arrays.sort($0)"),
  method("Arrays.fill", "填充数组", "Arrays.fill($0)"),
  method("Arrays.asList", "转为列表", "Arrays.asList($0)"),
  method("Collections.sort", "集合排序", "Collections.sort($0)"),
  method("Math.max", "取较大值", "Math.max($0)"),
  method("Math.min", "取较小值", "Math.min($0)"),
  method("Math.abs", "绝对值", "Math.abs($0)"),
  method("Integer.MAX_VALUE", "int 最大值", "Integer.MAX_VALUE"),
  method("Integer.MIN_VALUE", "int 最小值", "Integer.MIN_VALUE"),
  method("Integer.parseInt", "字符串转整数", "Integer.parseInt($0)"),
  method("String.valueOf", "转为字符串", "String.valueOf($0)"),
  method("System.out.println", "输出并换行", "System.out.println($0);"),
  method("list.add", "列表追加", "list.add($0)"),
  method("list.get", "读取列表元素", "list.get($0)"),
  method("list.size", "列表长度", "list.size()"),
  method("map.get", "读取哈希表", "map.get($0)"),
  method("map.put", "写入哈希表", "map.put($0)"),
  method("map.getOrDefault", "带默认值读取", "map.getOrDefault($0)"),
  method("map.containsKey", "判断键是否存在", "map.containsKey($0)"),
  method("set.add", "加入集合", "set.add($0)"),
  method("set.contains", "判断集合元素", "set.contains($0)"),
  method("queue.offer", "入队", "queue.offer($0)"),
  method("queue.poll", "出队", "queue.poll()"),
  method("queue.peek", "查看队首", "queue.peek()"),
  method("deque.offerFirst", "加入双端队列头部", "deque.offerFirst($0)"),
  method("deque.offerLast", "加入双端队列尾部", "deque.offerLast($0)"),
  method("deque.pollFirst", "弹出头部", "deque.pollFirst()"),
  method("deque.pollLast", "弹出尾部", "deque.pollLast()"),
  method("new ArrayList<>()", "创建动态数组", "new ArrayList<>()"),
  method("new HashMap<>()", "创建哈希表", "new HashMap<>()"),
  method("new HashSet<>()", "创建哈希集合", "new HashSet<>()"),
  method("new ArrayDeque<>()", "创建双端队列", "new ArrayDeque<>()"),
  method("new PriorityQueue<>()", "创建优先队列", "new PriorityQueue<>()"),
  method("new int[n]", "创建长度 n 的数组", "new int[n]"),
  method("new int[n][m]", "创建二维数组", "new int[n][m]"),
  method("new String[n]", "创建字符串数组", "new String[n]"),
  snippet(
    "fori",
    "for 循环",
    "for (int i = 0; i < n; i++) {\n    $0\n}",
  ),
  snippet(
    "foreach",
    "增强 for 循环",
    "for (int num : nums) {\n    $0\n}",
  ),
  snippet("if () {}", "条件分支", "if (condition) {\n    $0\n}"),
  snippet("while () {}", "while 循环", "while (condition) {\n    $0\n}"),
  snippet(
    "try/catch",
    "异常处理",
    "try {\n    $0\n} catch (Exception e) {\n    \n}",
  ),
  snippet("class Solution", "LeetCode 类骨架", "class Solution {\n    $0\n}"),
  snippet(
    "main",
    "Java 入口方法",
    "public static void main(String[] args) {\n    $0\n}",
  ),
  snippet(
    "list-new",
    "创建 List",
    "List<Integer> list = new ArrayList<>();\n$0",
  ),
  snippet(
    "map-new",
    "创建 Map",
    "Map<Integer, Integer> map = new HashMap<>();\n$0",
  ),
  snippet(
    "set-new",
    "创建 Set",
    "Set<Integer> seen = new HashSet<>();\n$0",
  ),
  snippet(
    "swap",
    "交换两个变量",
    "int temp = a;\na = b;\nb = temp;$0",
  ),
];

export function getJavaCompletions(prefix: string, limit = 10) {
  if (!prefix) return JAVA_COMPLETIONS.slice(0, limit);
  return JAVA_COMPLETIONS.filter((item) => item.label.startsWith(prefix))
    .sort((left, right) => {
      const leftExact = left.label === prefix ? 0 : 1;
      const rightExact = right.label === prefix ? 0 : 1;
      if (leftExact !== rightExact) return leftExact - rightExact;
      if (left.label.length !== right.label.length) {
        return left.label.length - right.label.length;
      }
      return left.label.localeCompare(right.label);
    })
    .slice(0, limit);
}
