import assert from "node:assert/strict";
import test from "node:test";
import { GraphReader } from "../blue/GraphReader.js";
import { YamlReader } from "../blue/YamlReader.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { INotify } from "../../npm/dist/blue/exposure/INotify.js";
import { BeClasses } from "../../npm/dist/global/blueexposure/registry.js";
import { be, meta, type } from "../../npm/dist/global/blueexposure/index.js";
import "../../npm/dist/blue/formats/graph/GraphReader.js";
import "../../npm/dist/blue/formats/yaml/YamlReader.js";

class RenamedNotification extends IRoot
{
  dampingRatio = 0;
  notifications = [];

  OnModified(key)
  {
    this.notifications.push([ key, this.dampingRatio ]);
    return true;
  }
}
meta.decorateField(RenamedNotification, "dampingRatio", type.float32);
be.define({
  name: "FreshReaderRenamedNotificationTest",
  interfaces: [ INotify ],
  members: [ [ be.ATTR, "damping", be.PERSIST | be.NOTIFY, "dampingRatio" ] ]
})(RenamedNotification);

const documents = [
  [ GraphReader, "GraphReader", '{"_type":"FreshReaderRenamedNotificationTest","damping":2.5}' ],
  [ YamlReader, "YamlReader", "type: FreshReaderRenamedNotificationTest\ndamping: 2.5\n" ]
];

for (const [ Reader, name, document ] of documents)
{
  test(`${name} notifies the stored member key after reading its exposed name`, () =>
  {
    // Carbon IRootReader.cpp:70,115-118 passes the member's storage, not the exposed attribute name.
    const library = [ BeClasses.GetClassRegistration(name) ];
    const fresh = [ { name, type: Reader } ];
    BeClasses.UnregisterClasses(library);
    BeClasses.RegisterClasses(fresh);
    try
    {
      const reader = BeClasses.CreateInstance(name);
      assert.equal(reader.constructor, Reader);
      const value = reader.ReadFromStream(new TextEncoder().encode(document));
      assert.notEqual(value, null, reader.GetErrorMessage());
      assert.equal(value.dampingRatio, 2.5);
      assert.deepEqual(value.notifications, [ [ "dampingRatio", 2.5 ] ]);
    }
    finally
    {
      BeClasses.UnregisterClasses(fresh);
      BeClasses.RegisterClasses(library);
    }
  });
}
