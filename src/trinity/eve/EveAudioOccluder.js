import { BeClasses } from "../../global/blueexposure/registry.js";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveAudioOccluder.h
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveAudioOccluder.cpp
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";

// Carbon's file-scope `static std::atomic<uint64_t> s_nextInstanceId{ 1 }` (cpp:9).
let s_nextInstanceId = 1;


/**
 * Carbon EveAudioOccluder (EveAudioOccluder.h:9-39): one
 * instance of a mesh's audio geometry in carbon-audio, keeping its transform
 * up to date. A plain C++ class with no Blue exposure.
 *
 * Not ported: the move constructor and move assignment (h:16-17, cpp:21-45)
 * and the deleted copies (h:18-19). Carbon moves an occluder when the vector
 * holding it reallocates, so the registration's instance ID moves with it
 * and the moved-from one takes a fresh ID. A JavaScript occluder is an object
 * reference that never moves, so there is nothing to transfer.
 *
 * @carbon
 */
@meta.define("EveAudioOccluder")
export class EveAudioOccluder
{

  /**
   * m_audio (ITr2AudGeometryPtr, h:34): the carbon-audio geometry this instance is registered with.
   *
   * @carbon
   */
  @type.rootRef("ITr2AudGeometry")
  _audio = null;

  /**
   * m_instanceId (uint64_t, h:35): unique per occluder, taken in the constructor (cpp:11-14).
   *
   * @carbon
   */
  @type.uint64
  _instanceId = s_nextInstanceId++;

  /**
   * m_geometrySetId (uint64_t, h:36-37): the registered AudioGeometryResData's ID, 0 while not registered.
   *
   * @carbon
   */
  @type.uint64
  _geometrySetId = 0;

  /**
   * m_transform (Matrix, h:38): the world transform last sent to carbon-audio.
   *
   * @carbon
   */
  @type.mat4
  _transform = mat4.create();

  /**
   * Releases the registration.
   * Carbon: ~EveAudioOccluder (trinity/trinity/Eve/SpaceObject/Utils/EveAudioOccluder.cpp:16-19).
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.Release();
  }

  /**
   * Carbon EveAudioOccluder::CreateAudioGeometry (cpp:47-52): carbon-audio's
   * geometry object, created by its Blue class name "AudGeometry", or null
   * when carbon-audio is not loaded.
   *
   * @implemented
   * @returns {ITr2AudGeometry|null} The geometry object, or null.
   * @carbon
   */
  static createAudioGeometry()
  {
    return BeClasses.CreateInstanceFromName("AudGeometry");
  }

  /**
   * Carbon EveAudioOccluder::Update (cpp:54-79): registers the mesh once its
   * audio geometry is loaded and registers it again when the resource
   * reloads; releases when there is nothing to register. Reads the resource,
   * so it runs from the synchronous update.
   *
   * @implemented
   * @param {ITr2AudGeometry|null} audio The carbon-audio geometry object.
   * @param {TriGeometryRes|null} geometry The mesh's geometry resource.
   * @param {number} meshIndex The mesh's index in the resource.
   * @param {mat4} worldTransform The instance's world transform.
   * @returns {void}
   * @carbon
   */
  Update(audio, geometry, meshIndex, worldTransform)
  {
    let audioGeometry = null;
    if (audio && geometry && geometry.IsGood())
    {
      audioGeometry = geometry.GetAudioGeometry(meshIndex);
    }

    if (!audioGeometry)
    {
      this.Release();
      return;
    }

    if (this._geometrySetId === audioGeometry.id && this._audio === audio)
    {
      this.SetTransform(worldTransform);
      return;
    }

    this.Release();
    this._audio = audio;
    this._geometrySetId = audioGeometry.id;
    mat4.copy(this._transform, worldTransform);
    this._audio.SetGeometry(this._geometrySetId, this._instanceId, audioGeometry.data, worldTransform);
  }

  /**
   * Carbon EveAudioOccluder::SetTransform (cpp:81-88): moves the registered
   * instance when its transform changed. Does not touch the resource.
   *
   * @implemented
   * @param {mat4} worldTransform The instance's world transform.
   * @returns {void}
   * @carbon
   */
  SetTransform(worldTransform)
  {
    if (this._geometrySetId !== 0 && !mat4.exactEquals(this._transform, worldTransform))
    {
      mat4.copy(this._transform, worldTransform);
      this._audio.SetGeometryTransform(this._geometrySetId, this._instanceId, worldTransform);
    }
  }

  /**
   * Carbon EveAudioOccluder::Release (cpp:90-98): removes the registered
   * instance from carbon-audio and drops the geometry object.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Release()
  {
    if (this._geometrySetId !== 0)
    {
      this._audio.RemoveGeometry(this._geometrySetId, this._instanceId);
      this._geometrySetId = 0;
    }
    this._audio = null;
  }

}
