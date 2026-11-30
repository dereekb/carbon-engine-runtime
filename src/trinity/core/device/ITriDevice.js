// Source: trinity/trinity/include/ITriDevice.h:30-52
import { exposure as be } from "#be";
import { IRoot } from "../../../blue/exposure/IRoot.js";

/**
 * Carbon ITriDevice (trinity/trinity/include/ITriDevice.h:30-52): the device's aspect ratio, screen-to-projection
 * mapping, presentation and device change. Defined by BLUE_DEFINE_INTERFACE (trinity/trinity/trinity.cpp:449);
 * TriDevice implements it and maps it (TriDevice_Blue.cpp:210). It has no fields.
 *
 * @carbon
 */
@be.interface({
  name: "ITriDevice",
  inherit: [ IRoot ]
})
export class ITriDevice extends IRoot
{
  /**
   * Carbon's `float AspectRatio()`.
   *
   * @abstract
   * @returns {number}
   * @carbon
   */
  @be.abstract
  AspectRatio()
  {
  }

  /**
   * Carbon's `void ScreenToProjection( int x, int y, float* fx, float* fy )` (ITriDevice.h:40-44).
   *
   * @abstract
   * @adapted Carbon's two float output pointers are the returned `{ x, y }`.
   * @param {number} _x Window-space x in pixels.
   * @param {number} _y Window-space y in pixels.
   * @returns {{x: number, y: number}} Projection coordinates.
   * @carbon
   */
  @be.abstract
  ScreenToProjection(_x, _y)
  {
  }

  /**
   * Carbon's `bool SetPresentation( int adapter, const Tr2PresentParametersAL* d3dpp )`.
   *
   * @abstract
   * @param {number} _adapter Which adapter.
   * @param {Tr2PresentParametersAL|null} _d3dpp Present parameters.
   * @returns {boolean}
   * @carbon
   */
  @be.abstract
  SetPresentation(_adapter, _d3dpp)
  {
  }

  /**
   * Carbon's `bool ChangeDevice( uint32_t adapter, Tr2WindowHandle hWnd, const Tr2PresentParametersAL* pp )`.
   *
   * @abstract
   * @param {number} _adapter Which adapter.
   * @param {*} _hWnd The output window.
   * @param {Tr2PresentParametersAL|null} _pp Present parameters.
   * @returns {boolean}
   * @carbon
   */
  @be.abstract
  ChangeDevice(_adapter, _hWnd, _pp)
  {
  }
}
