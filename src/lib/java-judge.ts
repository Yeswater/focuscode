import type {
  CompareMode,
  JavaJudgeSpec,
  ProblemTest,
} from "../types";
import type { RunnerCaseResult, RunnerResult } from "./runner";

export const JAVA_MAIN_CLASS = "FocusJudge";

const JAVA_BASE_IMPORTS = `import java.util.*;
import java.util.stream.*;
import java.util.function.*;
import java.math.*;
import java.lang.reflect.*;`;

const LIST_NODE_SOURCE = `class ListNode {
    int val;
    ListNode next;
    ListNode() {}
    ListNode(int val) { this.val = val; }
    ListNode(int val, ListNode next) { this.val = val; this.next = next; }
}`;

const TREE_NODE_SOURCE = `class TreeNode {
    int val;
    TreeNode left;
    TreeNode right;
    TreeNode() {}
    TreeNode(int val) { this.val = val; }
    TreeNode(int val, TreeNode left, TreeNode right) { this.val = val; this.left = left; this.right = right; }
}`;

const GRAPH_NODE_SOURCE = `class Node {
    public int val;
    public List<Node> neighbors;
    public Node() { val = 0; neighbors = new ArrayList<>(); }
    public Node(int val) { this.val = val; neighbors = new ArrayList<>(); }
    public Node(int val, List<Node> neighbors) { this.val = val; this.neighbors = neighbors; }
}`;

const PAIR_SOURCE = `class Pair<K, V> {
    private final K key;
    private final V value;
    public Pair(K key, V value) { this.key = key; this.value = value; }
    public K getKey() { return key; }
    public V getValue() { return value; }
    @Override public String toString() { return "(" + key + "," + value + ")"; }
}`;

const JAVA_HARNESS = String.raw`
public class FocusJudge {
    static Object asMapRaw(Object value) {
        return value;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> asMap(Object value) {
        return (Map<String, Object>) value;
    }

    @SuppressWarnings("unchecked")
    static List<Object> asList(Object value) {
        if (value == null) return new ArrayList<>();
        return (List<Object>) value;
    }

    static String text(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    static List<String> stringList(Object value) {
        List<String> out = new ArrayList<>();
        if (value == null) return out;
        for (Object item : asList(value)) out.add(text(item));
        return out;
    }

    static int numberInt(Object value) {
        if (value instanceof Number) return ((Number) value).intValue();
        if (value instanceof Boolean) return ((Boolean) value) ? 1 : 0;
        return Integer.parseInt(text(value));
    }

    static long numberLong(Object value) {
        if (value instanceof Number) return ((Number) value).longValue();
        return Long.parseLong(text(value));
    }

    static double numberDouble(Object value) {
        if (value instanceof Number) return ((Number) value).doubleValue();
        return Double.parseDouble(text(value));
    }

    static boolean numberBoolean(Object value) {
        if (value instanceof Boolean) return (Boolean) value;
        if (value instanceof Number) return ((Number) value).intValue() != 0;
        return Boolean.parseBoolean(text(value));
    }

    static char numberChar(Object value) {
        if (value instanceof Character) return (Character) value;
        if (value instanceof Number) return (char) ((Number) value).intValue();
        String s = text(value);
        return s.isEmpty() ? '\0' : s.charAt(0);
    }

    static Class<?> typeToClass(String type) throws Exception {
        switch (type) {
            case "int": return int.class;
            case "long": return long.class;
            case "double": return double.class;
            case "boolean": return boolean.class;
            case "char": return char.class;
            case "void": return void.class;
            case "String": return String.class;
            case "Integer": return Integer.class;
            case "Long": return Long.class;
            case "Double": return Double.class;
            case "Boolean": return Boolean.class;
            case "Character": return Character.class;
            case "ListNode": return ListNode.class;
            case "TreeNode": return TreeNode.class;
            case "Node": return Class.forName("Node");
            default:
                if (type.startsWith("List<")) return List.class;
                if (type.endsWith("[]")) {
                    String inner = type.substring(0, type.length() - 2);
                    return java.lang.reflect.Array.newInstance(typeToClass(inner), 0).getClass();
                }
                return Class.forName(type);
        }
    }

    static Object convert(Object raw, String type) throws Exception {
        if (raw == null) return null;
        if (type.startsWith("List<")) {
            String inner = type.substring(5, type.length() - 1);
            List<Object> out = new ArrayList<>();
            for (Object item : asList(raw)) out.add(convert(item, inner));
            return out;
        }
        if (type.endsWith("[]")) {
            String inner = type.substring(0, type.length() - 2);
            if (raw instanceof String && inner.equals("char")) {
                String s = (String) raw;
                char[] chars = new char[s.length()];
                for (int i = 0; i < s.length(); i++) chars[i] = s.charAt(i);
                return chars;
            }
            List<Object> list = asList(raw);
            Class<?> component = typeToClass(inner);
            Object array = java.lang.reflect.Array.newInstance(component, list.size());
            for (int i = 0; i < list.size(); i++) {
                java.lang.reflect.Array.set(array, i, convert(list.get(i), inner));
            }
            return array;
        }
        switch (type) {
            case "int": return raw instanceof Number ? ((Number) raw).intValue() : Integer.parseInt(text(raw));
            case "long": return raw instanceof Number ? ((Number) raw).longValue() : Long.parseLong(text(raw));
            case "double": return raw instanceof Number ? ((Number) raw).doubleValue() : Double.parseDouble(text(raw));
            case "boolean": return raw instanceof Boolean ? raw : Boolean.parseBoolean(text(raw));
            case "char": return numberChar(raw);
            case "String": return text(raw);
            case "Integer": return numberInt(raw);
            case "Long": return numberLong(raw);
            case "Double": return numberDouble(raw);
            case "Boolean": return numberBoolean(raw);
            case "Character": return numberChar(raw);
            case "ListNode": return buildList(asList(raw));
            case "TreeNode": return buildTree(asList(raw));
            case "Node": return buildGraph(asList(raw));
            case "Object": return raw;
            default: return raw;
        }
    }

    static Object[] convertArgs(List<Object> rawArgs, List<String> types) throws Exception {
        Object[] out = new Object[rawArgs.size()];
        for (int i = 0; i < rawArgs.size(); i++) {
            String type = i < types.size() ? types.get(i) : "Object";
            out[i] = convert(rawArgs.get(i), type);
        }
        return out;
    }

    static ListNode buildList(List<Object> values) {
        if (values == null || values.isEmpty()) return null;
        ListNode head = new ListNode(numberInt(values.get(0)));
        ListNode tail = head;
        for (int i = 1; i < values.size(); i++) {
            tail.next = new ListNode(numberInt(values.get(i)));
            tail = tail.next;
        }
        return head;
    }

    static TreeNode buildTree(List<Object> values) {
        if (values == null || values.isEmpty() || values.get(0) == null) return null;
        TreeNode root = new TreeNode(numberInt(values.get(0)));
        Queue<TreeNode> queue = new LinkedList<>();
        queue.offer(root);
        int index = 1;
        while (!queue.isEmpty() && index < values.size()) {
            TreeNode current = queue.poll();
            if (index < values.size() && values.get(index) != null) {
                current.left = new TreeNode(numberInt(values.get(index)));
                queue.offer(current.left);
            }
            index++;
            if (index < values.size() && values.get(index) != null) {
                current.right = new TreeNode(numberInt(values.get(index)));
                queue.offer(current.right);
            }
            index++;
        }
        return root;
    }

    static Node buildGraph(List<Object> edges) {
        if (edges == null || edges.isEmpty()) return null;
        int n = edges.size();
        Node[] nodes = new Node[n + 1];
        for (int i = 1; i <= n; i++) nodes[i] = new Node(i);
        for (int i = 0; i < n; i++) {
            for (Object neighbor : asList(edges.get(i))) {
                nodes[i + 1].neighbors.add(nodes[numberInt(neighbor)]);
            }
        }
        return nodes[1];
    }

    static Object serialize(Object value) {
        if (value == null) return null;
        if (value instanceof ListNode) return listToJson((ListNode) value);
        if (value instanceof TreeNode) return treeToJson((TreeNode) value);
        if (value instanceof Node) return graphToJson((Node) value);
        if (value instanceof Character) return String.valueOf(value);
        if (value instanceof Number || value instanceof Boolean || value instanceof String) return value;
        Class<?> cls = value.getClass();
        if (cls.isArray()) {
            int length = java.lang.reflect.Array.getLength(value);
            List<Object> out = new ArrayList<>();
            for (int i = 0; i < length; i++) out.add(serialize(java.lang.reflect.Array.get(value, i)));
            return out;
        }
        if (value instanceof List) {
            List<Object> out = new ArrayList<>();
            for (Object item : asList(value)) out.add(serialize(item));
            return out;
        }
        if (value instanceof Map) {
            Map<String, Object> out = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : ((Map<?, ?>) value).entrySet()) {
                out.put(String.valueOf(entry.getKey()), serialize(entry.getValue()));
            }
            return out;
        }
        return String.valueOf(value);
    }

    static List<Object> listToJson(ListNode head) {
        List<Object> out = new ArrayList<>();
        Set<ListNode> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        ListNode current = head;
        while (current != null && seen.add(current)) {
            out.add((long) current.val);
            current = current.next;
        }
        return out;
    }

    static List<Object> treeToJson(TreeNode root) {
        List<Object> out = new ArrayList<>();
        if (root == null) return out;
        Queue<TreeNode> queue = new LinkedList<>();
        queue.offer(root);
        while (!queue.isEmpty()) {
            TreeNode current = queue.poll();
            if (current == null) {
                out.add(null);
            } else {
                out.add((long) current.val);
                queue.offer(current.left);
                queue.offer(current.right);
            }
        }
        while (!out.isEmpty() && out.get(out.size() - 1) == null) out.remove(out.size() - 1);
        return out;
    }

    static List<Object> graphToJson(Node start) {
        if (start == null) return null;
        Map<Integer, Node> nodes = new TreeMap<>();
        Queue<Node> queue = new LinkedList<>();
        Set<Node> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        queue.offer(start);
        seen.add(start);
        while (!queue.isEmpty()) {
            Node current = queue.poll();
            nodes.put(current.val, current);
            for (Node neighbor : current.neighbors) {
                if (seen.add(neighbor)) queue.offer(neighbor);
            }
        }
        List<Object> out = new ArrayList<>();
        for (Node node : nodes.values()) {
            List<Object> neighbors = new ArrayList<>();
            List<Integer> vals = new ArrayList<>();
            for (Node neighbor : node.neighbors) vals.add(neighbor.val);
            Collections.sort(vals);
            for (Integer val : vals) neighbors.add((long) val);
            out.add(neighbors);
        }
        return out;
    }

    static TreeNode findTreeNode(TreeNode root, int value) {
        if (root == null) return null;
        if (root.val == value) return root;
        TreeNode left = findTreeNode(root.left, value);
        return left != null ? left : findTreeNode(root.right, value);
    }

    static ListNode nodeAt(ListNode head, int index) {
        ListNode current = head;
        int i = 0;
        while (current != null) {
            if (i == index) return current;
            current = current.next;
            i++;
        }
        return null;
    }

    static ListNode findListNode(ListNode head, ListNode target) {
        Set<ListNode> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        ListNode current = head;
        while (current != null && seen.add(current)) {
            if (current == target) return current;
            current = current.next;
        }
        return null;
    }

    static int indexOfNode(ListNode head, ListNode target) {
        Set<ListNode> seen = Collections.newSetFromMap(new IdentityHashMap<>());
        ListNode current = head;
        int index = 0;
        while (current != null && seen.add(current)) {
            if (current == target) return index;
            current = current.next;
            index++;
        }
        return -1;
    }

    static Method findMethod(Class<?> cls, String name, List<String> paramTypes) throws Exception {
        Class<?>[] expected = new Class<?>[paramTypes.size()];
        for (int i = 0; i < paramTypes.size(); i++) expected[i] = typeToClass(paramTypes.get(i));
        Class<?> current = cls;
        while (current != null) {
            for (Method method : current.getDeclaredMethods()) {
                if (!method.getName().equals(name)) continue;
                if (method.getParameterCount() != paramTypes.size()) continue;
                if (Arrays.equals(method.getParameterTypes(), expected)) return method;
            }
            current = current.getSuperclass();
        }
        current = cls;
        while (current != null) {
            for (Method method : current.getDeclaredMethods()) {
                if (method.getName().equals(name) && method.getParameterCount() == paramTypes.size()) return method;
            }
            current = current.getSuperclass();
        }
        throw new NoSuchMethodException(name + " with " + paramTypes.size() + " arguments");
    }

    static Method findMethodByCount(Class<?> cls, String name, int count) throws Exception {
        Class<?> current = cls;
        while (current != null) {
            for (Method method : current.getDeclaredMethods()) {
                if (method.getName().equals(name) && method.getParameterCount() == count) return method;
            }
            current = current.getSuperclass();
        }
        throw new NoSuchMethodException(name + " with " + count + " arguments");
    }

    static Constructor<?> findConstructor(Class<?> cls, int count) throws Exception {
        for (Constructor<?> constructor : cls.getDeclaredConstructors()) {
            if (constructor.getParameterCount() == count) return constructor;
        }
        throw new NoSuchMethodException(cls.getName() + " constructor with " + count + " arguments");
    }

    static Object runMethod(Map<String, Object> cfg, List<Object> rawArgs) throws Exception {
        String className = text(cfg.get("className"));
        String methodName = text(cfg.get("methodName"));
        List<String> paramTypes = stringList(cfg.get("paramTypes"));
        Class<?> cls = Class.forName(className);
        Method method = findMethod(cls, methodName, paramTypes);
        method.setAccessible(true);
        Object instance = null;
        if (!Modifier.isStatic(method.getModifiers())) {
            Constructor<?> constructor = cls.getDeclaredConstructor();
            constructor.setAccessible(true);
            instance = constructor.newInstance();
        }
        Object[] args = convertArgs(rawArgs, paramTypes);
        Object result = method.invoke(instance, args);
        int mutated = cfg.get("mutatedParam") == null ? -1 : numberInt(cfg.get("mutatedParam"));
        if (mutated >= 0) return serialize(args[mutated]);
        return serialize(result);
    }

    static Object runDesign(Map<String, Object> cfg, List<Object> rawPair) throws Exception {
        List<Object> ops = asList(rawPair.get(0));
        List<Object> callArgs = asList(rawPair.get(1));
        String className = text(cfg.get("className"));
        Class<?> cls = Class.forName(className);
        List<String> ctorTypes = stringList(cfg.get("constructorParamTypes"));
        List<Object> firstArgs = asList(callArgs.get(0));
        Constructor<?> constructor = findConstructor(cls, firstArgs.size());
        constructor.setAccessible(true);
        Object instance = constructor.newInstance(convertArgs(firstArgs, ctorTypes));
        Map<String, List<String>> methodTypes = new LinkedHashMap<>();
        for (Object item : asList(cfg.get("methods"))) {
            Map<String, Object> method = asMap(item);
            methodTypes.put(text(method.get("name")), stringList(method.get("paramTypes")));
        }
        List<Object> outputs = new ArrayList<>();
        outputs.add(null);
        for (int i = 1; i < ops.size(); i++) {
            String op = text(ops.get(i));
            List<Object> args = asList(callArgs.get(i));
            Method method = findMethodByCount(cls, op, args.size());
            method.setAccessible(true);
            List<String> types = methodTypes.get(op);
            if (types == null || types.isEmpty()) {
                types = new ArrayList<>();
                for (Object arg : args) types.add(inferType(arg));
            }
            Object result = method.invoke(instance, convertArgs(args, types));
            outputs.add(serialize(result));
        }
        return outputs;
    }

    static String inferType(Object raw) {
        if (raw instanceof Boolean) return "boolean";
        if (raw instanceof Number) return "int";
        if (raw instanceof String) return "String";
        if (raw instanceof List) {
            List<Object> list = asList(raw);
            if (list.isEmpty()) return "List<Integer>";
            Object first = list.get(0);
            if (first instanceof String) return "List<String>";
            if (first instanceof List) return "List<List<Integer>>";
            return "List<Integer>";
        }
        return "Object";
    }

    static Object runCodec(Map<String, Object> cfg, Object raw) throws Exception {
        String className = text(cfg.get("className"));
        Class<?> cls = Class.forName(className);
        Constructor<?> constructor = cls.getDeclaredConstructor();
        constructor.setAccessible(true);
        Object instance = constructor.newInstance();
        TreeNode root = buildTree(asList(raw));
        Method serializeMethod = findMethod(cls, "serialize", List.of("TreeNode"));
        Method deserializeMethod = findMethod(cls, "deserialize", List.of("String"));
        serializeMethod.setAccessible(true);
        deserializeMethod.setAccessible(true);
        Object serialized = serializeMethod.invoke(instance, root);
        Object tree = deserializeMethod.invoke(instance, serialized);
        return serialize(tree);
    }

    static Object runLca(Map<String, Object> cfg, List<Object> raw) throws Exception {
        TreeNode root = buildTree(asList(raw.get(0)));
        int pVal = numberInt(raw.get(1));
        int qVal = numberInt(raw.get(2));
        TreeNode p = findTreeNode(root, pVal);
        TreeNode q = findTreeNode(root, qVal);
        Class<?> cls = Class.forName(text(cfg.get("className")));
        Method method = findMethod(cls, text(cfg.get("methodName")), List.of("TreeNode", "TreeNode", "TreeNode"));
        method.setAccessible(true);
        Constructor<?> constructor = cls.getDeclaredConstructor();
        constructor.setAccessible(true);
        Object result = method.invoke(constructor.newInstance(), root, p, q);
        return result == null ? null : (long) ((TreeNode) result).val;
    }

    static Object runLinkedCycle(Map<String, Object> cfg, List<Object> raw) throws Exception {
        ListNode head = buildList(asList(raw.get(0)));
        int pos = numberInt(raw.get(1));
        if (head != null && pos >= 0) {
            ListNode tail = head;
            while (tail.next != null) tail = tail.next;
            tail.next = nodeAt(head, pos);
        }
        Class<?> cls = Class.forName(text(cfg.get("className")));
        Method method = findMethod(cls, text(cfg.get("methodName")), List.of("ListNode"));
        method.setAccessible(true);
        Constructor<?> constructor = cls.getDeclaredConstructor();
        constructor.setAccessible(true);
        Object result = method.invoke(constructor.newInstance(), head);
        boolean outputIndex = cfg.get("outputNodeIndex") != null && numberBoolean(cfg.get("outputNodeIndex"));
        if (outputIndex) {
            if (result == null) return null;
            return (long) indexOfNode(head, (ListNode) result);
        }
        return serialize(result);
    }

    static Object runIntersection(Map<String, Object> cfg, List<Object> raw) throws Exception {
        int intersectVal = numberInt(raw.get(0));
        ListNode headA = buildList(asList(raw.get(1)));
        ListNode headB = buildList(asList(raw.get(2)));
        int skipA = numberInt(raw.get(3));
        int skipB = numberInt(raw.get(4));
        if (intersectVal != 0) {
            ListNode shared = nodeAt(headA, skipA);
            if (shared != null) {
                if (skipB == 0) {
                    headB = shared;
                } else {
                    ListNode previous = nodeAt(headB, skipB - 1);
                    if (previous != null) previous.next = shared;
                }
            }
        }
        Class<?> cls = Class.forName(text(cfg.get("className")));
        Method method = findMethod(cls, text(cfg.get("methodName")), List.of("ListNode", "ListNode"));
        method.setAccessible(true);
        Constructor<?> constructor = cls.getDeclaredConstructor();
        constructor.setAccessible(true);
        Object result = method.invoke(constructor.newInstance(), headA, headB);
        return result == null ? null : (long) ((ListNode) result).val;
    }

    static Object runCase(Map<String, Object> cfg, Object raw) throws Exception {
        String kind = text(cfg.get("kind"));
        if (kind.equals("design")) return runDesign(cfg, asList(raw));
        if (kind.equals("codec")) return runCodec(cfg, raw);
        if (kind.equals("lca")) return runLca(cfg, asList(raw));
        if (kind.equals("linkedCycle")) return runLinkedCycle(cfg, asList(raw));
        if (kind.equals("intersection")) return runIntersection(cfg, asList(raw));
        return runMethod(cfg, asList(raw));
    }

    public static void main(String[] args) throws Exception {
        byte[] bytes = System.in.readAllBytes();
        String input = new String(bytes, java.nio.charset.StandardCharsets.UTF_8);
        Map<String, Object> cfg = asMap(Json.parse(input));
        List<Object> tests = asList(cfg.get("tests"));
        List<Object> results = new ArrayList<>();
        for (int i = 0; i < tests.size(); i++) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("index", (long) i);
            try {
                Object actual = runCase(cfg, tests.get(i));
                item.put("actual", actual);
            } catch (Throwable error) {
                Throwable cause = error;
                while (cause instanceof InvocationTargetException && cause.getCause() != null) {
                    cause = cause.getCause();
                }
                item.put("error", cause.getClass().getSimpleName() + ": " + String.valueOf(cause.getMessage()));
            }
            results.add(item);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("results", results);
        System.out.println("__FOCUSCODE_RESULT__" + Json.stringify(out));
    }

    static class Json {
        static Object parse(String text) {
            Parser parser = new Parser(text);
            Object value = parser.parseValue();
            parser.skipWhitespace();
            return value;
        }

        static String stringify(Object value) {
            if (value == null) return "null";
            if (value instanceof String) return quote((String) value);
            if (value instanceof Boolean) return String.valueOf(value);
            if (value instanceof Number) {
                double d = ((Number) value).doubleValue();
                if (Double.isNaN(d) || Double.isInfinite(d)) return "null";
                if (value instanceof Double || value instanceof Float) return String.valueOf(d);
                return String.valueOf(((Number) value).longValue());
            }
            if (value instanceof Map) {
                StringBuilder sb = new StringBuilder("{");
                boolean first = true;
                for (Map.Entry<?, ?> entry : ((Map<?, ?>) value).entrySet()) {
                    if (!first) sb.append(',');
                    first = false;
                    sb.append(quote(String.valueOf(entry.getKey()))).append(':').append(stringify(entry.getValue()));
                }
                return sb.append('}').toString();
            }
            if (value instanceof List) {
                StringBuilder sb = new StringBuilder("[");
                boolean first = true;
                for (Object item : (List<?>) value) {
                    if (!first) sb.append(',');
                    first = false;
                    sb.append(stringify(item));
                }
                return sb.append(']').toString();
            }
            return quote(String.valueOf(value));
        }

        static String quote(String value) {
            StringBuilder sb = new StringBuilder("\"");
            for (int i = 0; i < value.length(); i++) {
                char c = value.charAt(i);
                switch (c) {
                    case '"': sb.append("\\\""); break;
                    case '\\': sb.append("\\\\"); break;
                    case '\b': sb.append("\\b"); break;
                    case '\f': sb.append("\\f"); break;
                    case '\n': sb.append("\\n"); break;
                    case '\r': sb.append("\\r"); break;
                    case '\t': sb.append("\\t"); break;
                    default:
                        if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
                        else sb.append(c);
                }
            }
            return sb.append('"').toString();
        }

        static class Parser {
            private final String source;
            private int index;

            Parser(String source) {
                this.source = source;
            }

            void skipWhitespace() {
                while (index < source.length() && Character.isWhitespace(source.charAt(index))) index++;
            }

            Object parseValue() {
                skipWhitespace();
                if (index >= source.length()) throw new IllegalArgumentException("Unexpected end of JSON");
                char c = source.charAt(index);
                if (c == '{') return parseObject();
                if (c == '[') return parseArray();
                if (c == '"') return parseString();
                if (c == 't') { expect("true"); return Boolean.TRUE; }
                if (c == 'f') { expect("false"); return Boolean.FALSE; }
                if (c == 'n') { expect("null"); return null; }
                return parseNumber();
            }

            void expect(String token) {
                if (!source.startsWith(token, index)) throw new IllegalArgumentException("Invalid token at " + index);
                index += token.length();
            }

            Map<String, Object> parseObject() {
                Map<String, Object> out = new LinkedHashMap<>();
                index++;
                skipWhitespace();
                if (source.charAt(index) == '}') { index++; return out; }
                while (true) {
                    skipWhitespace();
                    String key = parseString();
                    skipWhitespace();
                    if (source.charAt(index) != ':') throw new IllegalArgumentException("Expected ':'");
                    index++;
                    out.put(key, parseValue());
                    skipWhitespace();
                    char next = source.charAt(index++);
                    if (next == '}') break;
                    if (next != ',') throw new IllegalArgumentException("Expected ',' or '}'");
                }
                return out;
            }

            List<Object> parseArray() {
                List<Object> out = new ArrayList<>();
                index++;
                skipWhitespace();
                if (source.charAt(index) == ']') { index++; return out; }
                while (true) {
                    out.add(parseValue());
                    skipWhitespace();
                    char next = source.charAt(index++);
                    if (next == ']') break;
                    if (next != ',') throw new IllegalArgumentException("Expected ',' or ']'");
                }
                return out;
            }

            String parseString() {
                if (source.charAt(index) != '"') throw new IllegalArgumentException("Expected string");
                index++;
                StringBuilder sb = new StringBuilder();
                while (index < source.length()) {
                    char c = source.charAt(index++);
                    if (c == '"') return sb.toString();
                    if (c != '\\') { sb.append(c); continue; }
                    char escaped = source.charAt(index++);
                    switch (escaped) {
                        case '"': sb.append('"'); break;
                        case '\\': sb.append('\\'); break;
                        case '/': sb.append('/'); break;
                        case 'b': sb.append('\b'); break;
                        case 'f': sb.append('\f'); break;
                        case 'n': sb.append('\n'); break;
                        case 'r': sb.append('\r'); break;
                        case 't': sb.append('\t'); break;
                        case 'u':
                            sb.append((char) Integer.parseInt(source.substring(index, index + 4), 16));
                            index += 4;
                            break;
                        default: throw new IllegalArgumentException("Invalid escape");
                    }
                }
                throw new IllegalArgumentException("Unterminated string");
            }

            Object parseNumber() {
                int start = index;
                while (index < source.length()) {
                    char c = source.charAt(index);
                    if ((c >= '0' && c <= '9') || c == '-' || c == '+' || c == '.' || c == 'e' || c == 'E') index++;
                    else break;
                }
                String token = source.substring(start, index);
                if (token.contains(".") || token.contains("e") || token.contains("E")) return Double.parseDouble(token);
                return Long.parseLong(token);
            }
        }
    }
}
`;

function stripComments(code: string) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

function declaresClass(code: string, name: string) {
  return new RegExp(`\\bclass\\s+${name}\\b`).test(stripComments(code));
}

function detectPublicClassName(code: string) {
  const match = stripComments(code).match(
    /\bpublic\s+(?:final\s+|abstract\s+|sealed\s+|non-sealed\s+)*(?:class|interface|enum|record)\s+([A-Za-z_$][\w$]*)/,
  );
  return match?.[1];
}

function splitUserSource(code: string) {
  const imports: string[] = [];
  const body = code
    .replace(/^\s*package\s+[^;]+;\s*$/gm, "")
    .replace(/^\s*import\s+([^;]+);\s*$/gm, (_line, spec: string) => {
      imports.push(spec.trim());
      return "";
    });
  return { imports, body };
}

export function normalizeJavaType(rawType: string) {
  const normalized = rawType.trim();
  const lower = normalized.toLowerCase().replace(/\s+/g, "");
  const map: Record<string, string> = {
    integer: "int",
    "integer[]": "int[]",
    "integer[][]": "int[][]",
    string: "String",
    "string[]": "String[]",
    "string[][]": "String[][]",
    character: "char",
    "character[]": "char[]",
    "character[][]": "char[][]",
    boolean: "boolean",
    "boolean[]": "boolean[]",
    double: "double",
    "double[]": "double[]",
    long: "long",
    "long[]": "long[]",
    void: "void",
    "list<integer>": "List<Integer>",
    "list<string>": "List<String>",
    "list<boolean>": "List<Boolean>",
    "list<double>": "List<Double>",
    "list<list<integer>>": "List<List<Integer>>",
    "list<list<string>>": "List<List<String>>",
    "list<list<boolean>>": "List<List<Boolean>>",
    listnode: "ListNode",
    "listnode[]": "ListNode[]",
    treenode: "TreeNode",
    node: "Node",
  };
  return map[lower] ?? normalized;
}

type BuildSourcesInput = {
  className: string;
  judge: JavaJudgeSpec;
  code: string;
  tests: Array<Pick<ProblemTest, "input">>;
};

export function buildJavaSources(input: BuildSourcesInput) {
  const { className, judge, code, tests } = input;
  const { imports: userImports, body: userBody } = splitUserSource(code);
  const userDeclaresList = declaresClass(userBody, "ListNode");
  const userDeclaresTree = declaresClass(userBody, "TreeNode");
  const userDeclaresNode = declaresClass(userBody, "Node");
  const userDeclaresPair = declaresClass(userBody, "Pair");
  const requiredTypes = new Set<string>();
  const collectType = (type?: string) => {
    if (!type) return;
    requiredTypes.add(type);
    const inner = type.match(/^List<(.+)>$/)?.[1];
    if (inner) collectType(inner);
    if (type.endsWith("[]")) requiredTypes.add(type.slice(0, -2));
  };
  for (const type of judge.paramTypes ?? []) collectType(type);
  collectType(judge.returnType);
  for (const type of judge.constructorParamTypes ?? []) collectType(type);
  for (const method of judge.methods ?? []) {
    for (const type of method.paramTypes) collectType(type);
    collectType(method.returnType);
  }
  if (judge.kind === "linkedCycle" || judge.kind === "intersection") {
    requiredTypes.add("ListNode");
  }
  if (judge.kind === "lca" || judge.kind === "codec") {
    requiredTypes.add("TreeNode");
  }
  const graphNodeIsPublicApi = requiredTypes.has("Node");
  let preparedBody = userBody;
  if (userDeclaresNode && !graphNodeIsPublicApi) {
    preparedBody = userBody.replace(/\bNode\b/g, "InternalNode");
  }
  const helpers: string[] = [];
  if (!userDeclaresList) helpers.push(LIST_NODE_SOURCE);
  if (!userDeclaresTree) helpers.push(TREE_NODE_SOURCE);
  if (!userDeclaresNode || !graphNodeIsPublicApi) helpers.push(GRAPH_NODE_SOURCE);
  if (!userDeclaresPair && /\bPair\s*</.test(stripComments(userBody))) {
    helpers.push(PAIR_SOURCE);
  }

  const harnessFile = [
    JAVA_BASE_IMPORTS,
    ...helpers,
    JAVA_HARNESS,
  ].join("\n\n");
  const userFile = [
    JAVA_BASE_IMPORTS,
    ...userImports.map((item) => `import ${item};`),
    preparedBody,
  ].join("\n");
  const publicClass = detectPublicClassName(preparedBody);
  const userFileName = `${publicClass ?? className}.java`;
  const cfg = {
    kind: judge.kind,
    className: judge.className,
    methodName: judge.methodName ?? null,
    paramTypes: judge.paramTypes ?? [],
    returnType: judge.returnType ?? "void",
    mutatedParam: judge.mutatedParam ?? -1,
    outputNodeIndex: Boolean(judge.outputNodeIndex),
    constructorParamTypes: judge.constructorParamTypes ?? [],
    methods: judge.methods ?? [],
    tests: tests.map((test) => test.input),
  };
  return {
    mainClass: JAVA_MAIN_CLASS,
    files: [
      { name: "FocusJudge.java", content: harnessFile },
      { name: userFileName, content: userFile },
    ],
    stdin: JSON.stringify(cfg),
  };
}

export function parseJudgeOutput(stdout: string) {
  const sentinel = "__FOCUSCODE_RESULT__";
  const line = stdout
    .split(/\r?\n/)
    .reverse()
    .find((item) => item.startsWith(sentinel));
  if (!line) return null;
  try {
    const parsed = JSON.parse(line.slice(sentinel.length)) as {
      results?: Array<{ index: number; actual?: unknown; error?: string }>;
    };
    return Array.isArray(parsed.results) ? parsed.results : null;
  } catch {
    return null;
  }
}

function deepClone(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(deepClone);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        deepClone(item),
      ]),
    );
  }
  return value;
}

function canonicalize(value: unknown, deep: boolean): unknown {
  if (Array.isArray(value)) {
    const items = value.map((item) => canonicalize(item, deep));
    if (deep) items.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    return items;
  }
  return value;
}

function sortByJson(items: unknown[]) {
  return [...items].sort((left, right) =>
    JSON.stringify(left).localeCompare(JSON.stringify(right)),
  );
}

function numbersClose(left: unknown, right: unknown, tolerance = 1e-5): boolean {
  if (typeof left === "number" && typeof right === "number") {
    if (Number.isNaN(left) && Number.isNaN(right)) return true;
    return Math.abs(left - right) <= tolerance;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((item, index) => numbersClose(item, right[index], tolerance))
    );
  }
  if (left && right && typeof left === "object" && typeof right === "object") {
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const keys = Object.keys(leftRecord);
    return (
      keys.length === Object.keys(rightRecord).length &&
      keys.every((key) => numbersClose(leftRecord[key], rightRecord[key], tolerance))
    );
  }
  return Object.is(left, right);
}

function normalizeAccounts(value: unknown) {
  if (!Array.isArray(value)) return value;
  return sortByJson(
    value.map((group) => {
      if (!Array.isArray(group)) return group;
      const [name, ...emails] = group;
      return [name, ...sortByJson(emails)];
    }),
  );
}

function validTopoOrder(actual: unknown, input: unknown[]) {
  if (!Array.isArray(actual)) return false;
  const numCourses = Number(input[0]);
  const prerequisites = Array.isArray(input[1]) ? (input[1] as unknown[][]) : [];
  if (actual.length !== numCourses) return false;
  const seen = new Set<number>();
  const position = new Map<number, number>();
  for (let index = 0; index < actual.length; index++) {
    const course = Number(actual[index]);
    if (!Number.isInteger(course) || course < 0 || course >= numCourses || seen.has(course)) {
      return false;
    }
    seen.add(course);
    position.set(course, index);
  }
  return prerequisites.every(([course, prerequisite]) => {
    const after = position.get(Number(course));
    const before = position.get(Number(prerequisite));
    return after !== undefined && before !== undefined && before < after;
  });
}

export function compareOutput(
  mode: CompareMode | undefined,
  actual: unknown,
  expected: unknown,
  input?: unknown[],
): boolean {
  const normalizedMode = mode ?? "exact";
  if (normalizedMode === "float") return numbersClose(actual, expected);
  if (normalizedMode === "unorderedDeep") {
    return (
      JSON.stringify(canonicalize(actual, true)) ===
      JSON.stringify(canonicalize(expected, true))
    );
  }
  if (normalizedMode === "unorderedOuter") {
    if (!Array.isArray(actual) || !Array.isArray(expected)) return false;
    return (
      JSON.stringify(sortByJson(actual)) === JSON.stringify(sortByJson(expected))
    );
  }
  if (normalizedMode === "accountsMerge") {
    return (
      JSON.stringify(normalizeAccounts(actual)) ===
      JSON.stringify(normalizeAccounts(expected))
    );
  }
  if (normalizedMode === "edgePairs") {
    const normalize = (value: unknown) =>
      Array.isArray(value)
        ? sortByJson(
            value.map((pair) =>
              Array.isArray(pair)
                ? [...pair].sort((left, right) => Number(left) - Number(right))
                : pair,
            ),
          )
        : value;
    return JSON.stringify(normalize(actual)) === JSON.stringify(normalize(expected));
  }
  if (normalizedMode === "topoOrder") {
    return input ? validTopoOrder(actual, input) : false;
  }
  return JSON.stringify(deepClone(actual)) === JSON.stringify(deepClone(expected));
}

export function evaluateJudgeOutput(input: {
  tests: ProblemTest[];
  compare?: CompareMode;
  stdout: string;
  stderr?: string;
  durationMs: number;
}) {
  const parsed = parseJudgeOutput(input.stdout);
  if (!parsed) {
    return {
      passed: false,
      passedCount: 0,
      totalCount: input.tests.length,
      durationMs: input.durationMs,
      output: input.stderr?.trim() || input.stdout.trim() || "判题程序没有返回结果。",
      cases: [],
    } satisfies RunnerResult;
  }
  let passedCount = 0;
  const cases: RunnerCaseResult[] = input.tests.map((test, index) => {
    const item = parsed.find((entry) => entry.index === index);
    const error = item?.error;
    const actual = item?.actual;
    const passed = !error && compareOutput(input.compare, actual, test.expected, test.input);
    if (passed) passedCount++;
    return {
      index,
      label: test.label,
      passed,
      input: test.input,
      expected: test.expected,
      ...(actual === undefined ? {} : { actual }),
      ...(error ? { error } : {}),
    };
  });
  const passed = passedCount === cases.length && cases.length > 0;
  const output = cases
    .map((item) => {
      const heading = `${item.passed ? "通过" : "未通过"} · ${item.label}`;
      if (item.error) {
        return `${heading}\n输入: ${JSON.stringify(item.input)}\n错误: ${item.error}`;
      }
      return `${heading}\n输入: ${JSON.stringify(item.input)}\n期望: ${JSON.stringify(item.expected)}\n实际: ${JSON.stringify(item.actual)}`;
    })
    .join("\n\n");
  return {
    passed,
    passedCount,
    totalCount: cases.length,
    durationMs: input.durationMs,
    output,
    cases,
  } satisfies RunnerResult;
}

export type JavaJudgeRequest = {
  files: Array<{ name: string; content: string }>;
  mainClass: string;
  stdin: string;
};
