// A row of small rounded labels, one per technology.
export default function TagList({ tags }: { tags: string[] }) {
  return (
    <ul className='tag-list' aria-label='Technologies'>
      {tags.map((tag) => <li key={tag}>{tag}</li>)}
    </ul>
  );
}
