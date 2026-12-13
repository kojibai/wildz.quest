export const marketHandle=(value:string)=>`@${value.trim().replace(/^@+/,'').replace(/\.receiz\.id$/i,'').toLowerCase()}`;
