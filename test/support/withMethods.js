/**
 * Gives a real instance the answers a test needs, through `t.mock.method`, so a typed pointer slot holds an object
 * of its class (with its class record) rather than a plain object. Each named method must exist on the instance's
 * class: `t.mock.method` throws for one it lacks. The mocks are restored when the test ends.
 * @template T
 * @param {import("node:test").TestContext} t The test.
 * @param {T} object A real instance.
 * @param {Object<string, Function>} methods Replacement methods by name.
 * @returns {T} The same instance.
 */
export function withMethods(t, object, methods)
{
  for (const [ name, method ] of Object.entries(methods)) t.mock.method(object, name, method);
  return object;
}
