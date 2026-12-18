export type SampleProps = {
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  label: string;
};
export function Sample(props: SampleProps) { return props.label; }
