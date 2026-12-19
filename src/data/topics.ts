export { topics, topicById } from "./localProblems";
import { topics } from "./localProblems";

export function getTopic(id: string) {
  return topics.find((topic) => topic.id === id);
}
