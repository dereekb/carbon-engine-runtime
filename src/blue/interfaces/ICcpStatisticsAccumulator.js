import { IRoot } from "../exposure/IRoot.js";
// Source: blue/include/ICcpStatisticsAccumulator.h:7-10
import { meta } from "#schema";
import { exposure as be } from "#be";


/**
 * Carbon ICcpStatisticsAccumulator (blue/include/ICcpStatisticsAccumulator.h:7-10): takes one statistics sample at
 * a time. Defined by BLUE_DEFINE_INTERFACE_EXPORT (blue/src/InterfaceDefinitions.cpp:24). Tr2LineGraph implements it.
 *
 * @carbon
 */
export class ICcpStatisticsAccumulator extends IRoot
{
  /**
   * Carbon's `void Add( double val )`.
   *
   * @abstract
   * @param {number} _val The sample.
   * @returns {void}
   * @carbon
   */
  Add(_val) {}
}

meta.decorateMethod(ICcpStatisticsAccumulator, "Add", be.abstract);

be.interface({
  name: "ICcpStatisticsAccumulator",
  inherit: [ IRoot ]
})(ICcpStatisticsAccumulator);
