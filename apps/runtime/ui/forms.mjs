// Form primitives. Names and attributes are developer-owned; values are escaped.
import { esc } from './shell.mjs';
export const field=(k,v)=>'<input type="hidden" name="'+k+'" value="'+esc(v)+'">';
export const select=(k,opts,selected)=>'<select name="'+k+'">'+opts.map(([v,n])=>'<option value="'+esc(v)+'"'+(v===selected?' selected':'')+'>'+esc(n)+'</option>').join("")+'</select>';
export const input=(k,type="text",attrs="")=>'<input name="'+k+'" type="'+type+'" '+attrs+'>';
export const table=(heads,rs)=>'<div class="table-wrap"><table><thead><tr>'+heads.map(x=>'<th>'+x+'</th>').join("")+'</tr></thead><tbody>'+rs.join("")+'</tbody></table></div>';

