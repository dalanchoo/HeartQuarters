import { useMemo, useState } from 'react';
import type { ExpressionCategory } from './api';
import { filterCategoryOptions } from './expressionPlanning';

export function ExpressionCategoryTree({ categories, selected, suggested = [], onChoose, onToggle }: {
  categories: ExpressionCategory[];
  selected: string[];
  suggested?: string[];
  onChoose: (path: string) => void;
  onToggle?: (path: string) => void;
}) {
  const [query, setQuery] = useState('');
  const children = useMemo(() => {
    const map = new Map<string | null, ExpressionCategory[]>();
    for (const node of categories) map.set(node.parent, [...(map.get(node.parent) ?? []), node]);
    return map;
  }, [categories]);
  const visible = useMemo(() => {
    if (!query.trim()) return null;
    const options = categories.filter(c => c.path).map(c => ({ value: c.path, label: c.path.split('/').join(' > ') }));
    const paths = new Set<string>();
    for (const option of filterCategoryOptions(options, query)) {
      const parts = option.value.split('/');
      for (let i = 1; i <= parts.length; i++) paths.add(parts.slice(0, i).join('/'));
    }
    return paths;
  }, [categories, query]);

  const branch = (node: ExpressionCategory) => {
    const { path, name, totalCount } = node;
    if (visible && path && !visible.has(path)) return null;
    const kids = children.get(path) ?? [];
    const active = path ? selected.includes(path) : selected.length === 0;
    const suggestedBranch = path && suggested.some(category => category === path || category.startsWith(path + '/'));
    const label = suggestedBranch ? `${name}, Suggested Category` : name;
    const style = `project-link${active ? ' active' : ''}${suggestedBranch ? ' suggested-category' : ''}`;
    const contents = <><span className="title">{name}</span><span className="muted">{totalCount}</span></>;
    const row = onToggle ? <>
      <button type="button" className={style} aria-label={label} aria-pressed={active} onClick={() => onChoose(path)}>{contents}</button>
      {path && <input type="checkbox" aria-label={`Include ${path.replaceAll('/', ' › ')}`} checked={active} onChange={() => onToggle(path)} />}
    </> : <a href="#" className={style} onClick={event => { event.preventDefault(); onChoose(path); }}>{contents}</a>;
    if (!path) return <div key={path}><div className="expression-category-row">{row}</div>{kids.map(branch)}</div>;
    if (!kids.length) return <div key={path} className="tree-leaf expression-category-row">{row}</div>;
    const open = visible !== null || !!suggestedBranch || selected.some(category => category === path || category.startsWith(path + '/'));
    return <details key={path} className="tree-node" open={open}>
      <summary>{row}</summary>
      <div className="tree-children">{kids.map(branch)}</div>
    </details>;
  };
  return <>
    <input aria-label="Search Expressions" className="search" type="search" placeholder="Search expressions, e.g. fear" value={query} onChange={event => setQuery(event.target.value)} />
    {children.get(null)?.map(branch)}
    {visible?.size === 0 && <p className="muted small-text">No matching categories.</p>}
  </>;
}
