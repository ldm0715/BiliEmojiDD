import type { GridComponents } from 'react-virtuoso'

function SpacerTop() {
  return <div className="h-4" />
}

function SpacerBottom() {
  return <div className="h-4" />
}

function SpacerBottomDock() {
  return <div className="h-20" />
}

/**
 * 标准虚拟网格上下留白组件（保持模块级稳定引用，避免 VirtuosoGrid 重复重建）。
 */
export const VIRTUAL_GRID_COMPONENTS: GridComponents = {
  Header: SpacerTop,
  Footer: SpacerBottom
}

/**
 * 带底部悬浮 SelectionDock 时的虚拟网格留白组件，避免末行卡片被遮挡。
 */
export const VIRTUAL_GRID_DOCK_COMPONENTS: GridComponents = {
  Header: SpacerTop,
  Footer: SpacerBottomDock
}
