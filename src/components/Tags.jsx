import { catColors, elementColors } from '../shared/archive'

export function CategoryTag({ category }) {
  return <span className="cat-tag" style={{ '--tag': catColors[category] }}>{category}</span>
}

export function ElementTags({ elements }) {
  return (
    <span className="element-tags">
      {elements.map((el) => (
        <span key={el} className="element-tag" style={{ color: elementColors[el] }}>{el}</span>
      ))}
    </span>
  )
}
